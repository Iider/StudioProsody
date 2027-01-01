"""从已有缓存重放排序，不需要 GPU。"""

import argparse
import csv
import json
from pathlib import Path

import numpy as np

if __package__:
    from .ranking import check_order, rank
else:
    from ranking import check_order, rank


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", type=Path, required=True)
    p = parser.parse_args().run
    root = Path(__file__).resolve().parents[1]
    rows = list(
        map(json.loads, (root / "索引/样本.jsonl").read_text("utf8").splitlines())
    )

    ctx = json.loads((p / "context.json").read_text("utf8"))["plans"]
    with np.load(p / "emb.npz") as data, np.load(p / "voice.npz") as heads:
        check_order(rows, data, heads)
        cos = data["audio"] @ data["query"].T
        lists, best = rank(rows, ctx, cos, heads)
    for i, a in enumerate(best):
        print(i + 1, a["id"], round(a["score"], 3), a["original_text"])
    with (p / "逐句选样.csv").open("w", encoding="utf-8-sig", newline="") as fp:
        w = csv.writer(fp)
        w.writerow(
            [
                "句序",
                "目标稿件",
                "表达意图",
                "是否选中",
                "单句名次",
                "样本编号",
                "参考转写",
                "长度秒",
                "语速_汉字每秒",
                "中位音高Hz",
                "融合分_非概率",
                "结构分",
                "语境重排对数差",
                "声学距离",
                "风格余弦",
                "参考音频路径_相对库根目录",
            ]
        )
        for i, part in enumerate(lists):
            for j, a in enumerate(part):
                w.writerow(
                    [
                        i + 1,
                        ctx[i]["text"],
                        ctx[i]["goal"],
                        "是" if a == best[i] else "否",
                        j + 1,
                        a["id"],
                        a["original_text"],
                        a["duration_ms"] / 1000,
                        a["speed"],
                        a["median_hz"],
                        *[
                            round(a[k], 6)
                            for k in [
                                "score",
                                "structure",
                                "qwen",
                                "distance",
                                "cosine",
                            ]
                        ],
                        a["audio"],
                    ]
                )
    (p / "rankings.json").write_text(
        json.dumps(lists, ensure_ascii=False, indent=2), encoding="utf8"
    )
    (p / "selected.json").write_text(
        json.dumps(best, ensure_ascii=False, indent=2), encoding="utf8"
    )


if __name__ == "__main__":
    main()
