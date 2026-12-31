"""从原始清单重建派生数据。人工标注必须另存。"""

import csv
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

import numpy as np
import parselmouth as pm

ROOT = Path(__file__).resolve().parents[1]
manifests = list((ROOT / "素材").glob("*/片段清单.csv"))
if len(manifests) > 1:
    raise ValueError("素材目录下有多份片段清单，请只保留一份")
DATA = manifests[0].parent if manifests else ROOT / "素材/片段"
OUT = ROOT / "索引"


def ms(s):
    h, m, sec, frac = map(int, re.split("[:,.]", s))
    return ((h * 60 + m) * 60 + sec) * 1000 + frac


def subtitles(path):
    cues = []
    for block in re.split(r"\n\s*\n", path.read_text(encoding="utf-8-sig").strip()):
        _, times, *lines = block.splitlines()
        start, end = map(ms, times.split(" --> "))
        cues.append((start, end, "".join(lines).strip()))
    return sorted(cues)


def features(path):
    snd = pm.Sound(str(path))
    x = snd.values[0]
    pitch = snd.to_pitch(time_step=0.01, pitch_floor=65, pitch_ceiling=500)
    f = pitch.selected_array["frequency"]
    v = f[f > 0]
    hz = np.percentile(v, [10, 50, 90]).round(2).tolist() if v.size else [None] * 3
    n = int(snd.sampling_frequency * 0.01)
    energy = 10 * np.log10(
        np.mean(x[: len(x) // n * n].reshape(-1, n) ** 2, axis=1) + 1e-12
    )
    quiet = energy < np.percentile(energy, 90) - 30
    edges = np.flatnonzero(np.diff(np.r_[False, quiet, False])).reshape(-1, 2)
    pauses = [
        [int(i) * 10, int(j) * 10]
        for i, j in edges
        if j - i >= 15 and i and j < len(quiet)
    ]
    return {
        "duration_ms": round(snd.duration * 1000),
        "f0_hz_p10_50_90": hz,
        "rms_dbfs": round(float(10 * np.log10(np.mean(x * x) + 1e-12)), 2),
        "pauses_ms": pauses,
        "voiced_ratio": round(float(np.mean(f > 0)), 3),
    }


def build():
    with (DATA / "片段清单.csv").open(encoding="utf-8-sig", newline="") as fp:
        rows = list(csv.reader(fp))[1:]
    if not rows:
        raise ValueError("片段清单没有数据行")
    sources = {row[0].split("/")[0] for row in rows}
    tracks = {s: subtitles(ROOT / f"素材/上下文/校对稿/{s}.srt") for s in sources}
    result = {}
    for wav, sub, old, start, end, _, state, text in rows:
        path = DATA / wav
        key = path.stem
        src = path.parent.name
        a, b = ms(start), ms(end)
        cues = tracks[src]
        match = [t for lo, hi, t in cues if lo == a and hi == b]
        left = [c for c in cues if c[1] <= a][-5:]
        right = [c for c in cues if c[0] >= b][:5]
        if key in result or b <= a:
            raise ValueError(key)
        flags = []
        if not match:
            flags.append("校对稿时间未精确匹配")
        elif text.strip() != match[0]:
            flags.append("校对稿文字差异")
        if (
            path.with_suffix(".txt").read_text(encoding="utf-8-sig").strip()
            != text.strip()
        ):
            flags.append("TXT差异")
        if "".join(t for _, _, t in subtitles(DATA / sub)) != text.strip():
            flags.append("SRT差异")
        feat = features(path)
        if abs(feat["duration_ms"] - (b - a)) > 50:
            flags.append("时长差异")
        if not feat["voiced_ratio"]:
            flags.append("无有效音高")
        result[key] = dict(
            id=key,
            source=src,
            original_id=old,
            start_ms=a,
            end_ms=b,
            audio=path.relative_to(ROOT).as_posix(),
            text=text,
            status=state,
            before=left,
            after=right,
            flags=flags,
            **feat,
            chars_per_sec=round(
                len(re.findall(r"[\u4e00-\u9fff]", text)) * 1000 / feat["duration_ms"],
                2,
            ),
            sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
        )
    OUT.mkdir(exist_ok=True)
    with (OUT / "样本.jsonl").open("w", encoding="utf8") as fp:
        for item in result.values():
            print(json.dumps(item, ensure_ascii=False), file=fp)
    with (OUT / "语气库速查.csv").open("w", encoding="utf-8-sig", newline="") as fp:
        writer = csv.writer(fp)
        writer.writerow(
            [
                "编号",
                "原验收状态",
                "核对提示",
                "时长秒",
                "汉字每秒",
                "中位音高Hz",
                "内部停顿数",
                "前一段",
                "校对文本",
                "后一段",
                "音频相对路径",
            ]
        )
        for r in result.values():
            writer.writerow(
                [
                    r["id"],
                    r["status"],
                    "、".join(r["flags"]),
                    r["duration_ms"] / 1000,
                    r["chars_per_sec"],
                    r["f0_hz_p10_50_90"][1],
                    len(r["pauses_ms"]),
                    r["before"][-1][2] if r["before"] else "",
                    r["text"],
                    r["after"][0][2] if r["after"] else "",
                    r["audio"],
                ]
            )
    print(len(result), len(sources), sum(map(len, tracks.values())))
    print(Counter(f for r in result.values() for f in r["flags"]))


if __name__ == "__main__":
    build()
