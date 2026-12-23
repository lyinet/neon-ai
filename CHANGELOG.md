# 更新日志（Changelog）

本项目遵循 [语义化版本（Semantic Versioning）](https://semver.org/lang/zh-CN/)。

## [1.0.0] - 2026-12-24

**2026 岁末来信 · 私人手札工坊（Year-in-AI Letter）** 首个跨平台完整开源版本正式发布。

### 核心能力与里程碑

- **跨平台一键启动与环境体检**
  - 新增 `start-mac.command`（macOS）与 `start-windows.bat`（Windows）双击启动器，自动检测 Node.js、安装依赖、构建并打开浏览器欢迎页。
  - 新增统一主 CLI 入口 `year-in-ai-letter` / `year-letter`（支持 `--port`、`--no-open`、`--welcome`、`--lang`、`--doctor`、`--mcp`、`--scan`、`--help`、`--version`），自动探测空闲端口与跨平台 Python 解释器。
  - Python 提取器全面适配 macOS / Windows / Linux 路径布局、`pathlib` 只读 SQLite URI 与跨平台用户目录隐私脱敏。
- **全盘多源只读扫描 + 15 项本地隐私脱敏**
  - 支持 20+ 本机 AI 工具只读扫描（按 `coding` / `chat` / `import` / `encrypted` 分类，支持 `--sources` / `--exclude` / `--categories` 筛选）。
  - 覆盖 15 项本地隐私正则脱敏（API Key、Bearer、JWT、数据库连接串、`sshpass`、显式与无前缀密码、手机号、邮箱、IPv4、长哈希、macOS/Linux/Windows 用户主目录路径）。
  - 支持 `.json`（含 ChatGPT/Claude 官方导出）、`.jsonl`、`.md`、`.txt`、`.csv` 手动导入与 7 套中英文加密/云端工具引导提示词。
- **两阶段 Map-Reduce 双语长信管线与专属插画**
  - 先并行提炼全年项目记忆卡与月度时间线档案（`memory-dossier-2026.json`），再撰写出 3000～5000 字中文或 1800～3000 词英文定论长信，杜绝工具次数统计与周报腔。
  - 支持 `--reuse-dossier` 复用记忆档案、中英文长信双语并存落盘、流式超时自动回退与专属 AI 氛围插画生成。
- **7 套博物馆级中英文艺术信纸 + AI 模板魔法工作室**
  - 内置 4 套中文信纸（国风宣纸笺、经典方格稿纸、素雅横线信纸、手写墨笺）与 3 套英文信纸（羊皮纸手札、复古牛皮纸信笺、简约亚麻信纸），含 Google Fonts 手写体、真方格锁格/横线贴线、叠纸微投影与 3D 立体火漆/朱砂方印。
  - 支持自然语言描述现场 AI 制模与严格 XSS/CSS 安全清洗，支持打印级独立 HTML/PDF 导出。
- **零 API Key 生态：标准 Agent Skill + stdio MCP Server**
  - 内置 `year-in-ai-letter` 标准 Agent Skill 与一键安装器，支持 WorkBuddy、豆包、Claude Code、Cursor、Codex、Antigravity、OpenCode。
  - 内置零依赖标准 MCP Server（`year-letter-mcp`，6 个标准工具，stdout 100% 纯净 JSON-RPC 2.0），Web 集成中心支持一键安装、`.zip` 下载与在线握手自检。
- **高感官仪式感与双语体验**
  - 全站一键 `中 / EN` 实时切换（385 对中英词典）与宣纸 × 羊皮纸双语欢迎引导页。
  - 复古火漆信封拆封仪式、Canvas 2x 高清金句分享海报工坊（`3:4` / `1:1` / `16:9`）、2026 年度灵魂画像与好奇心标本馆、2027 回信时间胶囊（本地 `0o600` 持久化 + 可选 Neon Postgres 同步）。
  - 多模型 4 角色 Provider 配置（Neon AI Gateway、本机已登录 CLI、OpenAI、Anthropic、DeepSeek、豆包或任意兼容中转站）。
