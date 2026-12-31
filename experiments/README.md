# 六句讲解稿选样实验

在同一位讲述人的语料中，为六句中文讲解各选一段参考录音。命令均从仓库根目录运行。实验会读取完整本地索引，包含待验收片段。请预先确认所有素材均可用于本次实验。

## 1. 准备

先按 [建库说明](../文档/建库流程.md) 生成索引。每段都是 44.1 kHz 单声道 WAV。使用单独的 Python 3.12 环境，按设备选择匹配的 PyTorch、torchaudio 安装源。其余依赖可用 `python -m pip install -r experiments/requirements.txt` 安装。CUDA 可用时优先使用显卡。

模型须单独准备。以下用本地目录举例。仅加载可信来源，编码器会导入模型目录中的 Python 文件。

- `模型/voice/` 放 [VoiceCLAP-Commercial](https://huggingface.co/laion/voiceclap-commercial/tree/4e0170bf9a7e29704dd3a26ca92855b3cdd8706c) 中的模型代码、配置、分词器和 model.safetensors。
- 在同一目录放 [VoiceNet](https://huggingface.co/laion/voicenet-dimension-predictors-commercial/tree/cdafe5170561eaadb09f012ed5ae48e4f82b7b91) 的 predict.py 和 regression 子目录下的 TEMP、CHNK、RANG、EMPH、AROU 五个 .pt 文件。
- `模型/qwen/` 放 [Qwen3-Reranker-0.6B](https://huggingface.co/Qwen/Qwen3-Reranker-0.6B/tree/e61197ed45024b0ed8a2d74b80b4d909f1255473) 的完整权重、配置和分词器文件。

准备 `素材/稿件.txt`，UTF-8，每句一行。这个实验的读法顺序固定为开场介绍、交代背景、转述期待、让步转折、个人体会、解释收束。换其他类型的稿件时需要一起调整 rerank.py 的意图和规则、encode.py 的英文读法提示、ranking.py 的目标区间。

## 2. 选样

```sh
python experiments/encode.py --models 模型/voice --run 输出/试验01
python experiments/rerank.py --model 模型/qwen --script 素材/稿件.txt --run 输出/试验01
python experiments/select_refs.py --run 输出/试验01
```

- 编码阶段生成 emb.npz 和 voice.npz。读法向量与声音预测共用一个音频编码器。
- 文本阶段保留 3.2～11.5 秒、有声帧比例至少 38%、以句号结尾的片段，排除部分特殊字符及基础校验问题。按句式取每句最多 36 个候选，用相邻片段和当前转写重排，生成 context.json。
- 排序阶段在每句内部按四个名次做加权 RRF 融合。结构、语境、声学、风格权重依次为 30%、30%、34%、6%。分数只用于排序。声学分在同一讲述人的百分位上比较语速、音域、强调、激活和断句，容许目标上下浮动 12 个百分点。
- 每句取前五名。动态规划扣除相邻语速、音高以及非预期风格跳变的代价，全段禁止重复使用同一录音。如果没有可行解，请扩大可用素材范围。

逐句选样.csv 和 rankings.json 保存候选，selected.json 保存按稿件顺序排列的最终选择。路径相对项目根目录。可只重跑第三步覆盖排序结果。更换素材或稿件请另建运行目录，避免缓存混用。

## 3. 可选合成

在已经安装好 IndexTTS 2.5 的独立环境中运行下列命令。引擎目录应包含 indextts 源码和 checkpoints 权重。该示例采用单独的音色录音和选出的语气录音。

```sh
python experiments/render_indextts.py --engine 模型/index-tts-2.5 --speaker 素材/音色.wav --run 输出/试验01
```

输出位于运行目录的 rendered 子目录，按 s0.wav 至 s5.wav 排列。脚本跳过已有文件，重新选样后请换新目录。它不做自动长稿切分、最终拼接或二次选优。使用其他引擎时可直接取用 selected.json 和 context.json 中的转写与目标文本。
