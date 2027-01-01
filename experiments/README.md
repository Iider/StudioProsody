# 六句讲解稿选样实验

在同一位讲述人的语料中，为六句中文讲解各选一段参考录音。命令均从仓库根目录运行。默认从完整本地索引中选样，包含待验收片段。加上 `--accepted-only` 可限制候选范围。请预先确认所有素材均可用于本次实验。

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
- 每句最多取前五名。动态规划扣除相邻语速、音高以及非预期风格跳变的代价，全段禁止重复使用同一录音。如果没有可行解，请扩大可用素材范围。

逐句选样.csv 和 rankings.json 保存候选，selected.json 保存按稿件顺序排列的最终选择。路径相对项目根目录。可只重跑第三步覆盖排序结果。更换素材或稿件请另建运行目录，避免缓存混用。

## 3. 可选合成

在已经安装好 IndexTTS 2.5 的独立环境中运行下列命令。引擎目录应包含 indextts 源码和 checkpoints 权重。该示例采用单独的音色录音和选出的语气录音。

```sh
python experiments/render_indextts.py --engine 模型/index-tts-2.5 --speaker 素材/音色.wav --run 输出/试验01
```

输出位于运行目录的 rendered 子目录，按 s0.wav 至 s5.wav 排列。脚本跳过已有文件，重新选样后请换新目录。它不做自动长稿切分、最终拼接或二次选优。使用其他引擎时可直接取用 selected.json 和 context.json 中的转写与目标文本。

## 4. 按语速筛选参考录音

默认沿用第 2 节的选样规则。想比较新旧结果，请另建运行目录。以下示例为六句都预留语速合适的候选，并要求第三句的参考落在目标范围内。

```sh
python experiments/encode.py --models 模型/voice --run 输出/试验02
python experiments/rerank.py --model 模型/qwen --script 素材/稿件.txt --run 输出/试验02 --balanced --tempo-lines 3
python experiments/select_refs.py --run 输出/试验02
```

|选项|作用|
|---|---|
|`--balanced`|每句先按句式留 24 条，再从剩余录音里选最多 12 条语速合适的。优先已验收，同等状态按句式排序。名额不足时按句式补齐，每句最多 36 条。|
|`--tempo-lines 3`|要求第三句只使用语速在目标范围内的录音。也可写成 `--tempo-lines 2 3`。没有合格录音时停止，明确指出句序。单独使用时，只对指定句启用改进的筛选规则。|
|`--accepted-only`|只让已验收的片段入围。计算语速百分位时仍以全库为基准。请另外核对录音的使用授权。|

启用改进规则后，开场若至少有 5 条片段包含介绍线索或位于原录音前 20 秒，就只在这些片段中检索。判断转述期待时，单独出现“如果”或“也许”不再算作表达意愿的线索。

筛选与排序共用[语速计算和目标区间](ranking.py)。在同一讲述人的录音里，实测字速的百分位占 60%，VoiceNet 预测语速的百分位占 40%。第三句的目标值是 0.52，允许上下浮动 0.12。这些数值表示相对快慢，与每秒汉字数的单位不同。

启用语速筛选前应先编码。新生成的 `emb.npz` 和 `voice.npz` 都记录了录音编号，程序会检查它们与索引的顺序。旧版 `voice.npz` 没有编号，只能和同次生成的 `emb.npz`、原索引一起使用。替换录音或更换编码器后须重新编码。

## 5. 检查成品语速并生成备选

使用第 4 节的选样结果，在装有 IndexTTS 2.5、NumPy 和 SciPy 的环境中运行。示例要求第三句每秒读 5.20～5.72 个汉字。这个范围仅用于演示，请根据稿件调整。

```sh
python experiments/render_indextts.py --engine 模型/index-tts-2.5 --speaker 素材/音色.wav --run 输出/试验02 --speed-range 3 5.20 5.72
```

`--speed-range` 的三个参数依次是句序、每秒汉字数下限和上限。句序从 1 开始，可以重复使用该选项检查不同句子。测速会去掉首尾留白，保留句中停顿。未指定范围的句子仍按第 3 节合成。

|第三句输出|内容|
|---|---|
|`s2.wav`|首次合成的音频。文件名中的序号从 0 开始。|
|`s2_seed.wav`|首次语速超出范围时，换一个随机种子重新合成。|
|`s2_pace.wav`|首次语速超出范围时，保留原种子，调整引擎时长系数 `duration_factor` 再生成。系数为实测字速除以目标区间中点，限制在 0.85～1.15。|
|`s2.json`|各版本的种子、时长系数、速度、停顿和检查结果。|

脚本保留所有版本。指定句已有同名成品、备选或检查记录时，请换新目录运行。其他句子若已有成品，脚本会跳过。额外生成的版本也可能超出范围，请核对错漏字、语气和衔接后再选用。

### 单独检查录音

[检查工具](check_render.py)可单独读取单声道 WAV。将示例中的两段文字替换为原稿和外部语音识别得到的转写。检查工具只接收一个文件，所以 `--speed-range` 只需填写下限和上限。

```sh
python experiments/check_render.py 输出/试验02/rendered/s2.wav --text "目标句原文" --transcript "实际识别文字" --speed-range 5.20 5.72
```

工具按汉字数估算字速。数字、英文和同音字需结合试听核对。未提供识别文字时，字错误率 `cer` 为空。合成脚本也不会自动运行语音识别。
