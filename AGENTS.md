# StudioProsody 开发入口

项目为中文讲解稿挑选语气参考录音。使用说明见 [README](README.md)，开发优先级见 [路线图](ROADMAP.md)，已发布的开发记录见 [变更索引](CHANGELOG.md)。

## 目录和流程

- `工具/` 使用 Python 3.12 从录音和转写建立索引。`experiments/` 按预设读法选择样本，按需调用 IndexTTS 2.5 合成，并检查语速和停顿。测试在 `tests/`。
- [前端演示](frontend-demo/README.md) 使用 React、TypeScript 和 Vite。入口是 `frontend-demo/src/main.tsx`，界面由 `OrcaApp.tsx` 组织，`useStudio.tsx` 管理页面和项目状态。
- 新建项目时手动开始生成。语气库与音色独立。更换参考仅重做当前句，支持撤销。设置和项目保存在浏览器本地。

## 开发约定

沿用 Orca 组件和主题。每次提交只处理一项改动，提交前检查暂存范围并取得用户明确同意。

新增公共文档时，在 `.gitignore` 中逐个列出允许提交的文件。录音、真实配置、私有设计稿链接、缓存和生成产物留在本机。公开示例使用通用文件名和相对路径。

## 当前状态与下一步

Orca 深色版设计和前端交互已验收。下一步按[路线图](ROADMAP.md)统一逐句读法计划，随后对接实际服务。

## 实验资料

- [人声提取与轻度降噪](docs/人声提取与轻度降噪方案.md) 记录了单条音轨的处理参数、时长校验和对照结果。
- [用 IndexTTS 合成语音微调 GPT-SoVITS V4](docs/用%20IndexTTS%20合成语音微调%20GPT-SoVITS%20V4%20方案.md) 是待验证的实验设计。

## 已知问题

前端演示仅使用示例数据。实际选样实验仍依赖预设读法。验证方法见根目录及前端 README。
