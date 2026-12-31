"""在临时目录用合成信号检查建库流程，不读取本地录音。"""

import csv
import hashlib
import importlib.util
import json
import tempfile
import unittest
import wave
from pathlib import Path


class LibraryTest(unittest.TestCase):
    def test_build_index(self):
        for dependency in ("numpy", "parselmouth"):
            if importlib.util.find_spec(dependency) is None:
                self.skipTest(f"未安装 {dependency}，请安装 工具/requirements.txt")
        import numpy as np

        path = Path(__file__).resolve().parents[1] / "工具/建库.py"
        spec = importlib.util.spec_from_file_location("library", path)
        library = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(library)

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            library.ROOT, library.DATA, library.OUT = root, root / "样本", root / "索引"
            track = root / "素材/上下文/校对稿/01.srt"
            track.parent.mkdir(parents=True)
            cues = [
                f"{i + 1}\n00:00:0{i},000 --> 00:00:0{i + 1},000\n{text}"
                for i, text in enumerate(["起风了。", "下雨了。", "带把伞。"])
            ]
            track.write_text("\n\n".join(cues), encoding="utf8")
            audio = library.DATA / "01/clip.wav"
            audio.parent.mkdir(parents=True)
            audio.with_suffix(".txt").write_text("下雨了。", encoding="utf8")
            audio.with_suffix(".srt").write_text(
                cues[0].replace("起风", "下雨"), encoding="utf8"
            )
            with (library.DATA / "片段清单.csv").open(
                "w", encoding="utf8", newline=""
            ) as fp:
                writer = csv.writer(fp)
                writer.writerow(
                    ["音频", "字幕", "编号", "起点", "终点", "时长", "状态", "校对稿"]
                )
                writer.writerow(
                    [
                        "01/clip.wav",
                        "01/clip.srt",
                        "1",
                        "00:00:01,000",
                        "00:00:02,000",
                        1,
                        "已验收",
                        "下雨了。",
                    ]
                )

            signal = 12000 * np.sin(2 * np.pi * 180 * np.arange(16000) / 16000)
            signal[6400:9600] = 0
            with wave.open(str(audio), "wb") as wav:
                wav.setparams((1, 2, 16000, 0, "NONE", ""))
                wav.writeframes(signal.astype("<i2").tobytes())

            library.build()
            row = json.loads((library.OUT / "样本.jsonl").read_text(encoding="utf8"))
            self.assertEqual(row["flags"], [])
            self.assertEqual(row["before"], [[0, 1000, "起风了。"]])
            self.assertEqual(row["after"], [[2000, 3000, "带把伞。"]])
            self.assertEqual(row["duration_ms"], 1000)
            self.assertEqual(row["chars_per_sec"], 3)
            self.assertEqual(row["pauses_ms"], [[400, 600]])
            self.assertAlmostEqual(row["f0_hz_p10_50_90"][1], 180, delta=1)
            self.assertEqual(
                row["sha256"], hashlib.sha256(audio.read_bytes()).hexdigest()
            )
            with (library.OUT / "语气库速查.csv").open(
                encoding="utf-8-sig", newline=""
            ) as fp:
                (summary,) = csv.DictReader(fp)
            self.assertEqual(summary["校对文本"], row["text"])
            self.assertEqual(root / summary["音频相对路径"], audio)


if __name__ == "__main__":
    unittest.main()
