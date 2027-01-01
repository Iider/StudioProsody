"""语速候选、严格选样、缓存校验。"""

import unittest

import numpy as np

from experiments.ranking import check_order, on_tempo, rank, shortlist, tempo_profile


class PaceTest(unittest.TestCase):
    def test_new_candidates_have_room(self):
        order = list(range(60))
        rows = [{"status": "已验收" if k >= 48 else "待验收"} for k in order]
        tempo = np.full(60, 0.52)
        self.assertEqual(shortlist(order, rows, None, 2), order[:36])
        self.assertEqual(shortlist(order, rows, tempo, 2), order[:24] + order[48:])
        tempo[:] = 0
        tempo[54] = 0.52
        self.assertEqual(
            shortlist(order, rows, tempo, 2), order[:24] + [54] + order[24:35]
        )
        self.assertEqual(shortlist(order[:7], rows, tempo, 2), order[:7])

    def test_tempo_bands_and_cache_order(self):
        self.assertEqual(
            on_tempo(np.array([0.39, 0.40, 0.64, 0.65]), 2).tolist(),
            [False, True, True, False],
        )
        with self.assertRaises(ValueError):
            tempo_profile([1, 2], np.array([3, np.nan]))
        ids = [{"id": "a"}, {"id": "b"}]
        check_order(ids, {"id": ["a", "b"]}, {})
        with self.assertRaises(ValueError):
            check_order(ids, {"id": ["a", "b"]}, {"id": ["b", "a"]})

    def test_required_tempo(self):
        rows = [
            {
                "id": str(i),
                "text": "测试。",
                "audio": str(i),
                "duration_ms": 5000,
                "f0_hz_p10_50_90": [90, 120, 150],
                "chars_per_sec": i + 1,
            }
            for i in range(7)
        ]
        plans = [{"candidates": [{"k": i, "struct": 1, "q": 1}]} for i in range(6)]
        plans[2]["candidates"].append({"k": 6, "struct": 10, "q": 10})
        heads = {k: np.arange(7) for k in ("RANG", "TEMP", "AROU", "EMPH", "CHNK")}
        cos = np.zeros((7, 6))
        plans[2]["require_tempo"] = True
        short, chosen = rank(rows, plans, cos, heads)
        self.assertEqual([r["id"] for r in short[2]], ["2"])
        self.assertEqual(chosen[2]["id"], "2")
        plans[2]["candidates"].pop(0)
        with self.assertRaisesRegex(ValueError, "第 3 句无"):
            rank(rows, plans, cos, heads)


if __name__ == "__main__":
    unittest.main()
