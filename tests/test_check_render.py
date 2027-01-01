"""用临时合成信号检查去留白、句内停顿和转写复核。"""

import tempfile
import unittest
from pathlib import Path

import numpy as np
from scipy.io import wavfile

from experiments.check_render import inspect_render
from experiments.render_indextts import pace_targets, retry_factor


class CheckRenderTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "sample.wav"
        self.signal = np.zeros(120 * 220, dtype=np.int16)
        self.signal[20 * 220 : 53 * 220] = 8000
        self.signal[73 * 220 : 100 * 220] = -8000
        wavfile.write(self.path, 22050, self.signal)

    def test_trim_and_pauses(self):
        data = inspect_render(
            self.path, "雨停了，去散步。", "雨 停 了 去 散 步", (6, 7)
        )
        self.assertEqual(data["start_sample"], 14 * 220)
        self.assertEqual(data["end_sample"], 109 * 220)
        self.assertAlmostEqual(data["duration_s"], len(self.signal) / 22050)
        self.assertAlmostEqual(data["trimmed_s"], 95 * 220 / 22050)
        self.assertEqual(data["pauses_ms"], [[389, 589]])
        self.assertAlmostEqual(data["chars_per_sec"], 6 / data["trimmed_s"])
        self.assertEqual(data["cer"], 0)
        self.assertEqual(data["issues"], [])

    def test_missing_or_incorrect_transcript(self):
        missing = inspect_render(self.path, "不能去。", speed_range=(4, 5))
        self.assertIsNone(missing["cer"])
        self.assertIn("缺少识别结果", missing["issues"])
        self.assertIn("语速偏慢", missing["issues"])
        wrong = inspect_render(self.path, "不能去。", "能去", (1, 3))
        self.assertAlmostEqual(wrong["cer"], 1 / 3)
        self.assertIn("识别文本不一致", wrong["issues"])
        self.assertIn("语速偏快", wrong["issues"])

    def test_bounds_and_clipping(self):
        wavfile.write(self.path, 16000, np.full(16029, 32767, dtype=np.int16))
        data = inspect_render(self.path, "句尾", "句尾")
        self.assertEqual(data["start_sample"], 0)
        self.assertEqual(data["end_sample"], 16029)
        self.assertIn("疑似削波", data["issues"])
        with self.assertRaises(ValueError):
            inspect_render(self.path, "句尾", speed_range=(6, 4))

    def test_invalid_render(self):
        for signal in [
            np.zeros(22050),
            np.full(22050, np.nan),
            np.zeros((22050, 2)),
            np.ones(100),
        ]:
            with self.subTest(shape=signal.shape):
                wavfile.write(self.path, 22050, signal)
                with self.assertRaises(ValueError):
                    inspect_render(self.path, "试音")


class RenderPaceTest(unittest.TestCase):
    def test_render_pace(self):
        targets = pace_targets([("3", "5.2", "5.7")], 6)
        self.assertEqual(targets, {2: (5.2, 5.7)})
        self.assertIsNone(retry_factor(5.4, targets[2]))
        self.assertEqual(retry_factor(7, targets[2]), 1.15)
        self.assertEqual(retry_factor(2, targets[2]), 0.85)
        for entries in [[("7", "5", "6")], [("1", "6", "5")], [("1", "4", "5")] * 2]:
            with self.assertRaises(ValueError):
                pace_targets(entries, 6)
