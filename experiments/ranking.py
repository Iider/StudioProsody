"""综合结构、语境、声音和风格名次，并按相邻变化选出整组六段。"""

import numpy as np
from scipy.stats import rankdata


def scaled(x):
    return rankdata(x, method="average") / len(x)


def rank(rows, ctx, cos, heads):
    if len(ctx) != 6 or cos.shape != (len(rows), 6):
        raise ValueError("期望六句计划和每条录音对应的六个风格分数")
    hz = np.array([r["f0_hz_p10_50_90"] for r in rows], dtype=float)
    if not np.isfinite(hz).all() or np.any(hz <= 0):
        raise ValueError("请先核对索引中的无效音高")
    speed = np.array([r["chars_per_sec"] for r in rows])

    # One speaker: percentile scales, combining correlated evidence before ranking.
    tempo = 0.6 * scaled(speed) + 0.4 * scaled(heads["TEMP"])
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
    # text reading plan on speaker percentiles, in order: speed, range, emphasis, activation, chunking
    targets = np.array(
        [
            [0.50, 0.70, 0.63, 0.70, 0.46],
            [0.52, 0.42, 0.40, 0.42, 0.46],
            [0.52, 0.56, 0.56, 0.54, 0.54],
            [0.50, 0.66, 0.75, 0.62, 0.60],
            [0.53, 0.65, 0.64, 0.57, 0.58],
            [0.42, 0.48, 0.61, 0.46, 0.48],
        ]
    )
    lists = []
    for i, plan in enumerate(ctx):
        cand = plan["candidates"]
        if not cand or any(
            o.get("id", rows[o["k"]]["id"]) != rows[o["k"]]["id"] for o in cand
        ):
            raise ValueError("候选为空或与索引错位")
        ids = np.array([o["k"] for o in cand])
        text = np.array([o["struct"] for o in cand])
        q = np.array([o["q"] for o in cand])
        x = features[ids]
        dist = np.average(
            np.maximum(abs(x - targets[i]) - 0.12, 0),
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
