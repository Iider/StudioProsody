"""用本地 IndexTTS 2.5 对选样结果逐句合成。"""

import argparse
import json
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
    args = parser.parse_args()
    try:
        jobs = list(pending_sentences(args.run.resolve()))
    except (OSError, ValueError, TypeError, KeyError) as error:
        parser.error(str(error))
    if not jobs:
        return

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

    for i, text, audio, dest in jobs:
        seed = 14046 + i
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
                num_beams=1,
                temperature=0.75,
                top_p=0.85,
            )
        if not len(samples) or not np.isfinite(samples).all() or not np.any(samples):
            raise ValueError(f"第 {i + 1} 句合成结果异常")
        dest.parent.mkdir(exist_ok=True)
        with dest.open("xb") as output:
            sf.write(output, samples, sr, format="WAV", subtype="PCM_16")
        print(f"{dest.name}  {len(samples) / sr:.2f} 秒")


if __name__ == "__main__":
    main()
