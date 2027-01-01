"""用本地 IndexTTS 2.5 对选样结果逐句合成。"""

import argparse
import json
import math
import os
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def pending_sentences(run):
    selected = json.loads((run / "selected.json").read_text(encoding="utf-8-sig"))
    plans = json.loads((run / "context.json").read_text(encoding="utf-8-sig"))["plans"]
    if not selected or len(selected) != len(plans):
        raise ValueError("选样结果和读法计划必须非空且数量一致")
    for i, (ref, plan) in enumerate(zip(selected, plans)):
        dest = run / "rendered" / f"s{i}.wav"
        if dest.exists():
            print(f"保留已有文件 {dest.name}")
            continue
        text = plan["text"].strip()
        audio = (ROOT / ref["audio"]).resolve()
        if not text or not audio.is_file():
            raise ValueError(f"第 {i + 1} 句缺少文本或参考音频 {audio}")
        yield i, text, audio, dest


def pace_targets(entries, count):
    targets = {}
    for line, low, high in entries:
        i = int(line) - 1
        low, high = float(low), float(high)
        if i in targets or not 0 <= i < count or not 0 < low <= high < math.inf:
            raise ValueError("请按句序指定唯一、有效的汉字每秒速率范围")
        targets[i] = (low, high)
    return targets


def retry_factor(speed, limits):
    """只修正超出范围的句子，单次调节最多 15%。"""
    low, high = limits
    if low <= speed <= high:
        return None
    return min(1.15, max(0.85, speed / ((low + high) / 2)))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--engine",
        type=Path,
        required=True,
        help="含 indextts 和 checkpoints 的引擎目录",
    )
    parser.add_argument("--speaker", type=Path, required=True, help="音色参考录音")
    parser.add_argument(
        "--run",
        type=Path,
        required=True,
        help="含 selected.json 和 context.json 的选样目录",
    )
    parser.add_argument(
        "--device",
        choices=("auto", "cpu", "cuda"),
        default="auto",
        help="默认优先使用 CUDA",
    )
    parser.add_argument(
        "--speed-range",
        action="append",
        nargs=3,
        default=[],
        metavar=("LINE", "LOW", "HIGH"),
        help="句序从 1 开始。按汉字每秒检查成品，超出范围时额外合成两版，可重复指定",
    )
    args = parser.parse_args()
    try:
        run = args.run.resolve()
        jobs = list(pending_sentences(run))
        count = len(json.loads((run / "selected.json").read_text("utf-8-sig")))
        targets = pace_targets(args.speed_range, count)
        if not targets.keys() <= {job[0] for job in jobs}:
            raise ValueError("指定句已有成品，请为本次合成使用新的运行目录")
    except (OSError, ValueError, TypeError, KeyError) as error:
        parser.error(str(error))
    if not jobs:
        return

    if targets:
        if __package__:
            from .check_render import inspect_render
        else:
            from check_render import inspect_render

        for i in targets:
            folder = run / "rendered"
            if any(
                (folder / f"s{i}{suffix}").exists()
                for suffix in (".json", "_seed.wav", "_pace.wav")
            ):
                parser.error(f"第 {i + 1} 句已有检查记录或备选音频，请换新目录")

    engine = args.engine.resolve()
    speaker = args.speaker.resolve()
    checkpoints = engine / "checkpoints"
    if not speaker.is_file() or not (checkpoints / "config.yaml").is_file():
        parser.error("请检查音色录音和引擎目录中的 checkpoints/config.yaml")

    # 引擎使用相对路径查找辅助模型。上面的输入和输出路径必须先转为绝对路径。
    os.chdir(engine)
    sys.path.insert(0, str(engine))
    import numpy as np
    import soundfile as sf
    import torch
    from indextts.infer_v2_5 import IndexTTS2
    from omegaconf import OmegaConf

    device = args.device
    if device == "auto":
        device = "cuda" if torch.cuda.is_available() else "cpu"
    if device == "cuda" and not torch.cuda.is_available():
        parser.error("当前环境无法使用 CUDA，可指定 --device cpu")

    # 部分发行包保留了训练机上的权重路径，仅在临时配置中修正。
    config = OmegaConf.load(checkpoints / "config.yaml")
    for key, name in (("gpt_checkpoint", "gpt.pth"), ("s2mel_checkpoint", "s2mel.pth")):
        if not (checkpoints / config[key]).is_file():
            config[key] = name
    with tempfile.TemporaryDirectory() as temp:
        cfg = Path(temp) / "config.yaml"
        OmegaConf.save(config, cfg)
        model = IndexTTS2(
            cfg_path=str(cfg),
            model_dir=str(checkpoints),
            device=device,
            use_cuda_kernel=False,
            use_bf16=False,
            use_qwen_emo=False,
        )

    def synthesize(text, audio, dest, seed, factor=1.0):
        torch.manual_seed(seed)
        random.seed(seed)
        np.random.seed(seed)
        with torch.inference_mode():
            sr, samples = model.infer(
                spk_audio_prompt=str(speaker),
                emo_audio_prompt=str(audio),
                text=text,
                lang="zh",
                output_path=None,
                emo_alpha=0.82,
                use_random=False,
                interval_silence=180,
                duration_factor=factor,
                num_beams=1,
                temperature=0.75,
                top_p=0.85,
            )
        if not len(samples) or not np.isfinite(samples).all() or not np.any(samples):
            raise ValueError(f"{dest.name} 合成结果异常")
        dest.parent.mkdir(exist_ok=True)
        with dest.open("xb") as output:
            sf.write(output, samples, sr, format="WAV", subtype="PCM_16")
        print(f"{dest.name}  {len(samples) / sr:.2f} 秒")

    for i, text, audio, dest in jobs:
        seed = 14046 + i
        synthesize(text, audio, dest, seed)
        if i not in targets:
            continue
        limits = targets[i]
        first = inspect_render(dest, text, speed_range=limits)
        factor = retry_factor(first["chars_per_sec"], limits)
        attempts = [(dest, seed, 1.0, first)]
        if factor is not None:
            for suffix, alt_seed, duration in (
                ("seed", seed + 100, 1.0),
                ("pace", seed, factor),
            ):
                alt = dest.with_name(f"{dest.stem}_{suffix}.wav")
                synthesize(text, audio, alt, alt_seed, duration)
                attempts.append(
                    (
                        alt,
                        alt_seed,
                        duration,
                        inspect_render(alt, text, speed_range=limits),
                    )
                )
        report = {
            "line": i + 1,
            "text": text,
            "reference": str(audio),
            "speed_range": limits,
            "attempts": [
                {"file": path.name, "seed": n, "duration_factor": d, "check": check}
                for path, n, d, check in attempts
            ],
        }
        with dest.with_suffix(".json").open("x", encoding="utf8") as log:
            json.dump(report, log, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
