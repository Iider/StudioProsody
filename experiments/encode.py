"""对本地语气库编码，一次计算六类读法和五项声学指标。"""

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--models",
        type=Path,
        required=True,
        help="已审核的本地 VoiceCLAP 和 VoiceNet 模型目录",
    )
    parser.add_argument("--run", type=Path, required=True)
    args = parser.parse_args()
    p = args.models.resolve()
    output = args.run
    output.mkdir(exist_ok=True, parents=True)
    if (output / "emb.npz").exists() or (output / "voice.npz").exists():
        raise SystemExit("为避免覆盖，请指定新的运行目录")
    root = Path(__file__).resolve().parents[1]
    rows = list(
        map(json.loads, (root / "索引/样本.jsonl").read_text("utf8").splitlines())
    )

    import soundfile as sf
    import torch
    import torchaudio
    from safetensors.torch import load_file
    from transformers import BertTokenizerFast

    sys.path.insert(0, str(p))
    from modeling_voiceclap import VoiceCLAPSmall, VoiceCLAPSmallConfig
    from predict import MLPHead

    torch.set_num_threads(4)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    tok = BertTokenizerFast(tokenizer_file=str(p / "tokenizer.json"))
    model = VoiceCLAPSmall(
        VoiceCLAPSmallConfig(**json.loads((p / "config.json").read_text("utf8")))
    )
    model.load_state_dict(load_file(str(p / "model.safetensors")), strict=True)
    model.to(device).eval()
    queries = [
        "A warm welcoming and enthusiastic introduction, addressing the audience directly.",
        "The speaker calmly tells a story at an even pace in a matter of fact tone.",
        "A sincere and warm explanatory voice, with hopeful gentle emphasis.",
        "The speaker contrasts two ideas and stresses the second one, with firm conviction.",
        "A thoughtful personal comment, explaining an idea with expressive emphasis and varying intonation.",
        "The speaker concludes with quiet confidence and a firm falling cadence.",
    ]
    enc = tok(queries, padding=True, return_tensors="pt").to(device)
    print(
        [
            (s, ids.count(100), len(ids) - 2)
            for s, ids in zip(queries, tok(queries)["input_ids"])
        ]
    )
    resample = torchaudio.transforms.Resample(44100, 16000)

    def wave(r):
        x, sr = sf.read(root / r["audio"], dtype="float32")
        if sr != 44100 or x.ndim != 1:
            raise ValueError("需要 44.1 kHz 单声道输入 " + r["id"])
        return resample(torch.from_numpy(x))

    with torch.inference_mode():
        q = model.encode_text(enc.input_ids, enc.attention_mask).cpu()
        start = time.time()
        allx = []
        for i in range(0, len(rows), 4):
            wav = torch.nn.utils.rnn.pad_sequence(
                [wave(r) for r in rows[i : i + 4]], batch_first=True
            )
            emb = model.encode_waveform(wav.to(device)).cpu()
            assert torch.isfinite(emb).all()
            allx.append(emb)
            if i % 40 == 0:
                print(
                    i,
                    "time",
                    round(time.time() - start, 2),
                    "peakMiB",
                    torch.cuda.max_memory_allocated() // 1048576,
                )
        x = torch.cat(allx)
        np.savez(
            output / "emb.npz",
            query=q.numpy(),
            audio=x.numpy(),
            id=[r["id"] for r in rows],
            prompts=queries,
            sec=time.time() - start,
        )
        print(
            "complete",
            len(rows),
            round(time.time() - start, 2),
            torch.cuda.max_memory_allocated() // 1048576,
        )

    emb = x
    lab = p
    heads = {}
    for name in ["TEMP", "CHNK", "RANG", "EMPH", "AROU"]:
        with torch.serialization.safe_globals(
            [
                np.core.multiarray._reconstruct,
                np.ndarray,
                np.dtype,
                np.dtypes.Float32DType,
                np.dtypes.Float64DType,
            ]
        ):
            ck = torch.load(
                lab / f"regression/{name}.pt", map_location="cpu", weights_only=True
            )
        a = ck["arch"]
        h = MLPHead(a["D"], a["H"], a["p"], a["out"]).eval()
        h.load_state_dict(ck["state_dict"])
        with torch.inference_mode():
            heads[name] = (
                h(((emb - torch.tensor(ck["mu"])) / torch.tensor(ck["sd"])).float())
                .squeeze()
                .numpy()
            )
    np.savez(output / "voice.npz", id=[r["id"] for r in rows], **heads)


if __name__ == "__main__":
    main()
