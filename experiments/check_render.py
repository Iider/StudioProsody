"""测量中文单句成品，切除首尾留白后保留句内停顿。"""

import argparse
import json
import re
import unicodedata
from pathlib import Path

import numpy as np
from scipy.io import wavfile


def _normalized(text):
    return "".join(
        c for c in unicodedata.normalize("NFKC", text).casefold() if c.isalnum()
    )


def _cer(target, heard):
    """按插入、删除、替换各计一字。"""
    row = list(range(len(heard) + 1))
    for i, char in enumerate(target, 1):
        previous, row = row, [i]
        for j, other in enumerate(heard, 1):
            row.append(
                min(previous[j] + 1, row[-1] + 1, previous[j - 1] + (char != other))
            )
    return row[-1] / len(target)


def inspect_render(path, text, transcript=None, speed_range=None):
    """检查单声道 WAV。end_sample 不包含在切片中，停顿相对切片起点。

    字速仅计汉字。识别差异与语速异常仅供复核，缺少识别时 cer 为 None。
    """
    target = _normalized(text)
    if not target:
        raise ValueError("缺少有效稿件")
    rate, samples = wavfile.read(path)
    if rate < 100 or samples.ndim != 1:
        raise ValueError("需要有效采样率的单声道 WAV")
    frame = rate // 100
    if len(samples) < frame:
        raise ValueError("音频不足一帧")

    # scipy 把 24 位 PCM 左对齐到 int32，按容器位宽还原振幅。
    audio = samples.astype(np.float64)
    if samples.dtype.kind == "u":
        audio = (audio - 128) / 128
    elif samples.dtype.kind == "i":
        audio /= -int(np.iinfo(samples.dtype).min)
    if not np.isfinite(audio).all() or not np.any(audio):
        raise ValueError("音频为空音或包含非有限采样")

    issues = []
    if np.max(np.abs(audio)) >= 32767 / 32768:
        issues.append("疑似削波")

    # 与首次试听保持一致。保留起始帧前 6 帧，终点为末个有效帧下标加 10 帧。
    frames = audio[: len(audio) // frame * frame].reshape(-1, frame)
    energy = 10 * np.log10(1e-12 + np.mean(frames**2, axis=1))
    reference = np.percentile(energy, 90)
    active = np.flatnonzero(energy > reference - 38)
    start = max(0, int(active[0]) - 6) * frame
    end = min(len(audio), (int(active[-1]) + 10) * frame)
    seconds = (end - start) / rate

    # 与建库的停顿检测使用相同的能量门槛，排除两端静音。
    quiet = energy[start // frame : end // frame] < reference - 30
    edges = np.flatnonzero(np.diff(np.r_[False, quiet, False])).reshape(-1, 2)
    pauses = [
        [round(int(a) * frame * 1000 / rate), round(int(b) * frame * 1000 / rate)]
        for a, b in edges
        if b - a >= 15 and a > 0 and b < len(quiet)
    ]
    count = len(re.findall(r"[\u4e00-\u9fff]", text))
    speed = count / seconds
    if count != len(target):
        issues.append("非汉字读音需复核")
    if speed_range is not None:
        low, high = speed_range
        if not np.isfinite([low, high]).all() or not 0 <= low <= high:
            raise ValueError("语速区间应为由低到高的非负字速")
        if speed < low:
            issues.append("语速偏慢")
        elif speed > high:
            issues.append("语速偏快")

    heard = _normalized(transcript or "")
    cer = _cer(target, heard) if heard else None
    if cer is None:
        issues.append("缺少识别结果")
    elif cer:
        issues.append("识别文本不一致")
    return {
        "duration_s": len(audio) / rate,
        "trimmed_s": seconds,
        "start_sample": start,
        "end_sample": end,
        "chars_per_sec": speed,
        "pauses_ms": pauses,
        "cer": cer,
        "issues": issues,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path, help="单句 WAV 文件")
    parser.add_argument("--text", required=True, help="原稿")
    parser.add_argument("--transcript", help="语音识别文字")
    parser.add_argument(
        "--speed-range",
        type=float,
        nargs=2,
        metavar=("LOW", "HIGH"),
        help="汉字/秒范围",
    )
    args = parser.parse_args()
    try:
        report = inspect_render(args.path, args.text, args.transcript, args.speed_range)
    except (OSError, ValueError) as error:
        parser.error(str(error))
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
