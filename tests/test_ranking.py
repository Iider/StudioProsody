"""只使用虚构的候选和数值，检查排序与跨句选样。"""

import unittest

import numpy as np

from experiments.ranking import rank


class RankingTest(unittest.TestCase):
    def setUp(self):
        self.rows = [
            {
                "id": str(i),
                "audio": f"{i}.wav",
                "text": "示例。",
                "chars_per_sec": 5,
                "duration_ms": 4000,
                "f0_hz_p10_50_90": [90, 120, 160],
            }
            for i in range(7)
        ]
        self.cos = np.zeros((7, 6))
        self.heads = {k: np.ones(7) for k in ("TEMP", "RANG", "EMPH", "AROU", "CHNK")}
        self.plans = [
            {"candidates": [{"k": i, "id": str(i), "struct": 1, "q": 1}]}
            for i in range(6)
        ]

    def test_non_greedy(self):
        # 第一处的单句首选也恰好是第二处唯一可用的参考。
        self.plans[0]["candidates"].append({"k": 1, "id": "1", "struct": 3, "q": 4})
        short, selected = rank(self.rows, self.plans, self.cos, self.heads)
        self.assertEqual(short[0][0]["id"], "1")
        self.assertEqual([r["id"] for r in selected], list("012345"))

    def test_no_unique_path(self):
        self.plans[0] = self.plans[1]
        with self.assertRaisesRegex(ValueError, "不重复"):
            rank(self.rows, self.plans, self.cos, self.heads)

    def test_misaligned_index(self):
        self.plans[1]["candidates"][0]["id"] = "unknown"
        with self.assertRaisesRegex(ValueError, "错位"):
            rank(self.rows, self.plans, self.cos, self.heads)
