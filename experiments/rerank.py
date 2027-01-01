"""六句讲解实验：按句式筛选，再用 Qwen3 重排表达意图。"""

import argparse
import json
import re
from pathlib import Path

import numpy as np

if __package__:
    from .ranking import check_order, on_tempo, shortlist, tempo_profile
else:
    from ranking import check_order, on_tempo, shortlist, tempo_profile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--script", type=Path, required=True, help="UTF-8 六行稿件")
    parser.add_argument("--run", type=Path, required=True)
    parser.add_argument(
        "--balanced", action="store_true", help="从语速范围内补充最多 12 个候选"
    )
    parser.add_argument(
        "--accepted-only", action="store_true", help="只用清单中的已验收片段"
    )
    parser.add_argument(
        "--tempo-lines",
        type=int,
        nargs="+",
        choices=range(1, 7),
        default=[],
        help="仅从速度区间内选样的句序，从 1 开始",
    )
    args = parser.parse_args()
    p = args.run
    p.mkdir(exist_ok=True, parents=True)
    if (p / "context.json").exists():
        raise SystemExit("context.json 已存在，请指定新的运行目录")
    lines = args.script.read_text(encoding="utf-8-sig").strip().splitlines()
    if len(lines) != 6 or not all(t.strip() for t in lines):
        raise SystemExit("六句实验需要六行非空稿件")
    root = Path(__file__).resolve().parents[1]
    rows = list(
        map(json.loads, (root / "索引/样本.jsonl").read_text("utf8").splitlines())
    )

    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    # Six text-only reading plans, in script order. No reference IDs specified.
    goals = [
        "面向听众，热情自然地开场，介绍今天要讲的内容并报出标题。",
        "平稳叙述事情的来历，介绍人物和背景，接着往下讲。",
        "转述他人的愿望和有益的结果，真诚、关切，略强调好处。",
        "先让步再转折，突出后半句的肯定立场，语气坚定。",
        "分享个人感受，解释原因，对比两种情况，逐步加强，语调有起伏。",
        "承接问题，给出原因和明确结论，有把握地收束。",
    ]
    patterns = [
        [
            r"^各位好|^大家好|欢迎|^我是|^我叫",
            r"(今天|本期|这期|这一期|这次).{0,18}(讲|聊|说|谈|分享|介绍|看看|带|推荐)",
            r"叫[做作]?《|推荐|给大家|介绍|这期|这一期|今天|本期",
        ],
        [
            r"曾经|当时|当年|后来|那天|那时候|那个时候|之前|当初|有一天|有一位|前几天|前段时间|有一次|有一个|有位",
            r"他|她|一位|一名|朋友|同学|老师|收到|交给|告诉|有个",
            r"来自|是一个|是一|这是|当时|开始|发生|故事|经历|那年",
        ],
        [
            r"希望|期待|愿意|想要|想让|如果|也许",
            r"帮助|帮到|能够|可以|让|能让|为了|能给|能把|改变|提高|更好",
            r"大家|朋友|我们|孩子|同学|你们|他们|你|希望",
        ],
        [
            r"(虽然|尽管|即使|哪怕|固然|并不是|不是|不觉得|并不).{1,38}(但|可是|而是|却|也|还是)",
            r"但是|但|然而|不过|可是|反而|而是|却",
            r"其实|非常|重要|一定|真正|最|必须|关键|特别|需要|应该",
        ],
        [
            r"我.{0,15}(感受|发现|认为|觉得|明白|理解|意识|懂|体会|感觉|深有|深刻|印象|知道|读|看完)",
            r"因为|原因|为什么|解释|就是|理解|明白|意味着|在于|其实",
            r"有人|有些|一样|而|但是|却|以前|现在|相反|一方面|另外|一个|以后",
        ],
        [
            r"原因|这就是|归根|总之|说到底|因此|所以|结论|真相|秘诀|关键|答案|诀窍|总结|事实上|也就是说|这也是|换句话说",
            r"其实|都在|正是|才是|因为|证明|研究|告诉|在于|就是|只有|也就|由此",
            r"已经|非常|清楚|彻底|明确|一定|完全|真的|到底|确实|只有|真正|重要|最后",
        ],
    ]

    if args.balanced or 3 in args.tempo_lines:
        # 转述期待应有意愿线索。单独出现条件从句，无法判断是在祝愿还是警告。
        patterns[2][0] = r"希望|期待|盼望|愿意|想要|想让|愿望|期望|祝愿"

    def quality(r):
        t = r["text"]
        return (
            3200 <= r["duration_ms"] <= 11500
            and r["voiced_ratio"] >= 0.38
            and t.endswith("。")
            and not re.search(r"[!?！？A-Za-z0-9]|消音|滚蛋|他妈", t)
            and not any(
                f in r["flags"]
                for f in ["TXT差异", "SRT差异", "时长差异", "无有效音高"]
            )
        )

    def adjacent(k, offset):
        r = rows[k]
        if 0 <= k + offset < len(rows):
            a = rows[k + offset]
            if (
                a["source"] == r["source"]
                and (
                    r["start_ms"] - a["end_ms"]
                    if offset < 0
                    else a["start_ms"] - r["end_ms"]
                )
                < 2500
            ):
                return a["text"]
        return ""

    def compat(i, k):
        r = rows[k]
        t = r["text"]
        x = sum(
            w
            for w, pattern in zip([0.45, 0.29, 0.16], patterns[i])
            if re.search(pattern, t)
        )
        if i == 0:
            x += 0.32 * (r["start_ms"] < 20000)
        if i == 5:
            x += 0.22 * ("？" in adjacent(k, -1))
        if i == 4:
            x += 0.15 * ("我" in t)
        if i and r["start_ms"] < 10000:
            x -= 0.18
        x += 0.06 * bool(re.search(patterns[i][1], adjacent(k, -1) + adjacent(k, 1)))
        x += 0.11 * (1 - min(abs(len(t) - len(lines[i])) / len(lines[i]), 1)) + 0.07 * (
            t.count("。") == 1
        )
        return x

    pool = [
        k
        for k, r in enumerate(rows)
        if quality(r) and (not args.accepted_only or r["status"] == "已验收")
    ]
    tempo = None
    if args.balanced or args.tempo_lines:
        with np.load(p / "emb.npz") as emb, np.load(p / "voice.npz") as heads:
            check_order(rows, emb, heads)
            tempo = tempo_profile([r["chars_per_sec"] for r in rows], heads["TEMP"])
    openings = []
    if args.balanced or 1 in args.tempo_lines:
        # 开场要有招呼、介绍或原录音开头的证据，避免后文转折靠语速挤到第一。
        openings = [
            k
            for k in pool
            if rows[k]["start_ms"] < 20000
            or any(re.search(pat, rows[k]["text"]) for pat in patterns[0])
        ]
    print("pool", len(pool))
    short = []
    for i in range(6):
        eligible = openings if i == 0 and len(openings) >= 5 else pool
        ordered = sorted(eligible, key=lambda k: -compat(i, k))
        keys = shortlist(
            ordered,
            rows,
            tempo if args.balanced or i + 1 in args.tempo_lines else None,
            i,
        )
        if i + 1 in args.tempo_lines and not on_tempo(tempo[keys], i).any():
            raise SystemExit(f"第 {i + 1} 句无符合语速范围的参考录音")
        short.append(keys)
    if len(pool) < 6:
        raise SystemExit("通过初筛的录音不足六条")
    path = args.model
    device = "cuda" if torch.cuda.is_available() else "cpu"
    tok = AutoTokenizer.from_pretrained(
        path, local_files_only=True, padding_side="left"
    )
    m = (
        AutoModelForCausalLM.from_pretrained(
            path,
            torch_dtype=torch.float16 if device == "cuda" else torch.float32,
            local_files_only=True,
        )
        .to(device)
        .eval()
    )
    prefix = '<|im_start|>system\nJudge whether the Document meets the requirements based on the Query and the Instruct provided. Note that the answer can only be "yes" or "no".<|im_end|>\n<|im_start|>user\n'
    suffix = "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"

    def prompt(i, k):
        doc = f"上文：{adjacent(k, -1)[-22:]}。当前句：{rows[k]['text']} 下文：{adjacent(k, 1)[:22]}"
        return (
            prefix
            + "<Instruct>: 判断当前句在上下文中的表达作用和语气是否符合要求。忽略内容题材及专有名词，按说话方式匹配。\n<Query>: "
            + goals[i]
            + "\n<Document>: "
            + doc
            + suffix
        )

    yes, no = tok.convert_tokens_to_ids(["yes", "no"])
    result = []
    with torch.inference_mode():
        for i, keys in enumerate(short):
            scores = []
            for j in range(0, len(keys), 4):
                batch = tok(
                    [prompt(i, k) for k in keys[j : j + 4]],
                    padding=True,
                    return_tensors="pt",
                    add_special_tokens=False,
                ).to(device)
                z = (
                    m(**batch, use_cache=False, logits_to_keep=1)
                    .logits[:, -1, :]
                    .float()
                )
                scores.extend((z[:, yes] - z[:, no]).cpu().tolist())
            assert np.isfinite(scores).all()
            result.append(
                {
                    "goal": goals[i],
                    "require_tempo": i + 1 in args.tempo_lines,
                    "text": lines[i],
                    "candidates": [
                        {"k": k, "id": rows[k]["id"], "struct": compat(i, k), "q": q}
                        for k, q in zip(keys, scores)
                    ],
                }
            )
            print(
                i,
                [
                    (rows[k]["id"], round(compat(i, k), 2), round(s, 2))
                    for k, s in sorted(zip(keys, scores), key=lambda z: -z[1])[:4]
                ],
            )
    (p / "context.json").write_text(
        json.dumps(
            {
                "pool": len(pool),
                "balanced": args.balanced,
                "accepted_only": args.accepted_only,
                "plans": result,
            },
            ensure_ascii=False,
            indent=1,
        ),
        encoding="utf8",
    )


if __name__ == "__main__":
    main()
