"""综合结构、语境、声音和风格名次，并按相邻变化选出整组六段。"""

import numpy as np
from scipy.stats import rankdata

# text reading plan on speaker percentiles, in order: speed, range, emphasis, activation, chunking
TARGETS = np.array(
    [
        [0.50, 0.70, 0.63, 0.70, 0.46],
        [0.52, 0.42, 0.40, 0.42, 0.46],
        [0.52, 0.56, 0.56, 0.54, 0.54],
        [0.50, 0.66, 0.75, 0.62, 0.60],
        [0.53, 0.65, 0.64, 0.57, 0.58],
        [0.42, 0.48, 0.61, 0.46, 0.48],
    ]
)

TOLERANCE = 0.12


def scaled(x):
    return rankdata(x, method="average") / len(x)


def tempo_profile(speed, predicted):
    """使用同一讲述人的全库百分位，避免入围后再算百分位改变速度含义。"""
    if (
        np.shape(speed) != np.shape(predicted)
        or not np.isfinite([speed, predicted]).all()
    ):
        raise ValueError("语速数据与索引不符或含无效值")
    return 0.6 * scaled(speed) + 0.4 * scaled(predicted)


def on_tempo(values, line):
    return np.abs(values - TARGETS[line, 0]) <= TOLERANCE + 1e-12


def shortlist(ordered, rows, tempo, line):
    """先保留句式优先的 24 条，再给速度合适的录音 12 个名额。"""
    if tempo is None:
        return ordered[:36]
    fits = on_tempo(tempo, line)
    extra = [k for k in ordered[24:] if fits[k]]
    extra.sort(key=lambda k: rows[k]["status"] != "已验收")
    # 同等验收状态下保持原句式顺序，名额未用满时从原列表补足。
    return list(dict.fromkeys(ordered[:24] + extra[:12] + ordered[24:]))[:36]


def check_order(rows, embeddings, heads):
    expected = [r["id"] for r in rows]
    if list(embeddings["id"]) != expected or (
        "id" in heads and list(heads["id"]) != expected
    ):
        raise ValueError("索引与声音特征顺序不同")


def rank(rows, ctx, cos, heads):
    if len(ctx) != 6 or cos.shape != (len(rows), 6):
        raise ValueError("期望六句计划和每条录音对应的六个风格分数")
    hz = np.array([r["f0_hz_p10_50_90"] for r in rows], dtype=float)
    if not np.isfinite(hz).all() or np.any(hz <= 0):
        raise ValueError("请先核对索引中的无效音高")
    speed = np.array([r["chars_per_sec"] for r in rows])

    # One speaker: percentile scales, combining correlated evidence before ranking.
    tempo = tempo_profile(speed, heads["TEMP"])
    span = 0.65 * scaled(12 * np.log2(hz[:, 2] / hz[:, 0])) + 0.35 * scaled(
        heads["RANG"]
    )
    features = np.column_stack(
        [
            tempo,
            span,
            scaled(heads["EMPH"]),
            scaled(heads["AROU"]),
            scaled(heads["CHNK"]),
        ]
    )
    targets = TARGETS
    lists = []
    for i, plan in enumerate(ctx):
        cand = plan["candidates"]
        if not cand or any(
            o.get("id", rows[o["k"]]["id"]) != rows[o["k"]]["id"] for o in cand
        ):
            raise ValueError("候选为空或与索引错位")
        if plan.get("require_tempo"):
            fits = on_tempo(tempo, i)
            cand = [o for o in cand if fits[o["k"]]]
            if not cand:
                raise ValueError(f"第 {i + 1} 句无符合语速范围的参考录音")
        ids = np.array([o["k"] for o in cand])
        text = np.array([o["struct"] for o in cand])
        q = np.array([o["q"] for o in cand])
        x = features[ids]
        dist = np.average(
            np.maximum(abs(x - targets[i]) - TOLERANCE, 0),
            axis=1,
            weights=[0.27, 0.18, 0.23, 0.20, 0.12],
        )
        # weighted reciprocal rank fusion. Text context and acoustic scores each have a fixed total weight.
        score = np.zeros(len(ids))
        for values, w in [(text, 0.30), (q, 0.30), (-dist, 0.34), (cos[ids, i], 0.06)]:
            score += w * 11 / (10 + rankdata(-values, method="average"))
        part = []
        for n in np.argsort(-score)[:5]:
            k = int(ids[n])
            r = rows[k]
            part.append(
                {
                    "id": r["id"],
                    "audio": r["audio"],
                    "original_text": r["text"],
                    "score": float(score[n]),
                    "structure": float(text[n]),
                    "qwen": float(q[n]),
                    "distance": float(dist[n]),
                    "cosine": float(cos[k, i]),
                    "profile": features[k].tolist(),
                    "median_hz": float(hz[k, 1]),
                    "speed": float(speed[k]),
                    "duration_ms": r["duration_ms"],
                }
            )
        lists.append(part)
    # Dynamic programming, using the deviation from the desired change between successive lines.
    paths = {frozenset(): (0, [])}
    for i, part in enumerate(lists):
        new = {}
        for score, path in paths.values():
            for a in part:
                if any(b["id"] == a["id"] for b in path):
                    continue
                penalty = 0
                if path:
                    b = path[-1]
                    delta = (
                        np.array(a["profile"])
                        - b["profile"]
                        - (targets[i] - targets[i - 1])
                    )
                    penalty = (
                        0.16 * np.mean(abs(delta))
                        + 0.035
                        * min(3, abs(np.log2(a["median_hz"] / b["median_hz"])) * 6)
                        + 0.025 * min(2, abs(a["speed"] - b["speed"]))
                    )
                total = score + a["score"] - penalty
                state = (a["id"], frozenset(b["id"] for b in path))
                if state not in new or total > new[state][0]:
                    new[state] = (total, path + [a])
        paths = new
    if not paths:
        raise ValueError("前五名中没有不重复的可行组合")
    return lists, max(paths.values(), key=lambda z: z[0])[1]
