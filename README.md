# 2026 岁末来信 · 私人手札工坊（Year-in-AI Letter）

[English Documentation](./README.en.md)

> **见字如面，把这一年写给未来的自己。**  
> 一个**本地优先、零工具排行腔、支持零 API Key 宿主 AI 协作**的个人 AI 年度长信与私人记忆工坊。

它以**严格只读**的方式汇总你散落在本机 20+ 款 AI 工具中的 2026 对话记忆（并支持手动导入豆包、ChatGPT、Claude、Gemini、Kimi 等加密或云端平台记录），先在本地执行 **15 项正则隐私脱敏**，再通过两阶段 **Map-Reduce** 提炼全年项目脉络、五花八门的好奇心、坚持与疲惫，为你写下一封真正懂你一整年的深度长信——铺展在 **7 套中英文艺术手写信纸** 上，辅以 **AI 专属插画**、**复古火漆信封拆封仪式**、**2x 高清金句分享海报**、**2026 年度灵魂画像** 与 **2027 回信时间胶囊**。

---

## 核心特色

- **告别冰冷的“工具次数排行榜”**：不统计你敲了多少次 Prompt，而是串联全年的真实项目、深夜提问、情绪起伏与盲点，写出 3000～5000 字（或 1800～3000 英文词）像老朋友长谈般的岁末定论信。
- **全盘多源只读扫描 + 多格式手动导入**：
  - 自动只读扫描本机 20+ AI 工具（Claude Code、Devin CLI、Cursor、Codex、OpenCode、Trae CN、WorkBuddy、Phanthy Code、T3 Code、Antigravity、Gemini CLI、DeepSeek Harness、MimoCode、CodeArts、Pi、ZCode、LobeHub、OpenBot、Qoder、Kiro、Qwen 等）。
  - 针对本地加密或纯云端客户端（豆包、DoubaoWork、ChatGPT、Claude、Gemini、Kimi、Hark），内置 7 套中英文一键引导提示词，支持 `.json`（含官方导出）/ `.jsonl` / `.md` / `.txt` / `.csv` 拖拽导入并自动融合。
- **15 项本地隐私脱敏防线**：所有本地扫描与手动导入文本在离开本机前，自动脱敏 API Key（`sk-`/`ghp_`/`AIza`/`AKIA`）、Bearer Token、JWT、数据库连接串、`sshpass`、显式与无前缀服务器密码、11 位手机号、邮箱、IPv4、32+ 位长哈希与本机绝对主目录路径。
- **7 套博物馆级中英文艺术信纸 + AI 现场制模 + 专属插画**：
  - 中文：`国风宣纸笺`、`经典方格稿纸`（精准锁格）、`素雅横线信纸`（精准贴线）、`手写墨笺`
  - 英文：`羊皮纸手札`（3D 火漆）、`复古牛皮纸信笺`、`简约亚麻信纸`
  - 支持 AI 按风格描述现场设计并安全清洗新信纸，支持自动绘制 2 张氛围插画并导出打印级 HTML/PDF。
- **零 API Key 玩法（标准 Agent Skill + MCP Server）**：不懂配 API 密钥或中转站？一键将标准 `year-in-ai-letter` Skill 装入 WorkBuddy / Claude Code / Codex / Cursor / Antigravity / OpenCode，或接入内置 stdio MCP Server（6 个标准工具），直接借用本机已登录的 AI 完成扫描、写信与信纸排版。
- **高仪式感交互体验**：
  - **一键中英文双语切换** & 复古双语欢迎引导页
  - **复古火漆信封拆封仪式**（点击立体火漆印丝滑启封长信）
  - **金句分享海报工坊**（Canvas 2x 高清导出 `3:4` / `1:1` / `16:9` PNG，自动提取长信金句并支持融合 AI 插画）
  - **2026 年度灵魂画像与好奇心标本馆**（年度特质原型、交互式关键词云、跨界提问标本、月度情绪与节奏轴）
  - **2027 回信时间胶囊**（读完长信即刻提笔给一年后的自己写回信，火漆封存与倒计时收藏柜）

---

## 30 秒快速启动（macOS / Windows / Linux 跨平台）

### 方式 A：小白一键双击启动（推荐）
无需记住任何命令行，直接双击项目根目录的对应脚本（自动检查 Node.js、安装依赖、编译构建、自动挑选空闲端口并打开浏览器引导页）：
- **macOS**：双击 `start-mac.command`（如系统首次弹窗拦截，右键 → 打开即可）
- **Windows**：双击 `start-windows.bat`

### 方式 B：命令行 / CLI 一键启动与体检
环境要求：Node.js `>= 18`（推荐 `>= 20`），Python `>= 3.10`（仅用标准库，无需 `pip install`）。

```bash
# 1. 安装依赖并编译
npm install
npm run build

# 2. 运行跨平台环境体检（检查 Node、Python、构建产物、AI 配置与客户端目录）
npm run doctor
# 或直接执行主 CLI：node dist/cli.js --doctor

# 3. 启动私人手札工坊（自动找空闲端口并打开默认浏览器）
npm run cli
# 支持参数：--port 3000 / --no-open / --welcome / --lang en / --scan / --mcp / --help

# 也可通过 npx / 全局链接启动（npm link 或发包后）：
npx year-in-ai-letter --welcome
```

> 环境变量配置为**可选项**：如直接使用零 API Key 的 Skill / MCP 或本机已登录 CLI 可跳过配置；如需使用 Neon AI Gateway 或自定义 Postgres，复制 `.env.example` 为 `.env.local` 填入即可。

### 跨平台支持说明
- **macOS**：完整支持 `~/Library/Application Support` 与 `~/.local/share` 全部 20+ AI 工具只读扫描及 `open` 自动唤起浏览器。
- **Windows**：全面适配 `%APPDATA%` / `%LOCALAPPDATA%` 路径、Windows 编码目录解析、`pathlib` 跨平台只读 SQLite URI、`python` / `py -3` 自动探测以及 `C:\Users\<name>` 隐私路径脱敏。
- **Linux**：适配 `~/.config` / `~/.local/share` 与 `xdg-open` 浏览器打开。

---

## 零 API Key 接入指南（豆包 / WorkBuddy / Claude / Cursor / Codex）

即使完全不配置任何 API Key，你也可以通过以下两种方式免费使用：

### 方式一：安装标准 Agent Skill（`year-in-ai-letter`）
打开 Web 小程序的 **「Skill / MCP」** 标签页一键安装到本机已检测客户端，或在终端运行：
```bash
# 预览可安装的本机客户端目录
bash skill/year-in-ai-letter/install.sh --dry-run

# 自动安装到本机已检测到的全部客户端（WorkBuddy / Claude Code / Codex / Cursor / Antigravity / OpenCode）
bash skill/year-in-ai-letter/install.sh
```
也可以在网页端下载 `year-in-ai-letter-skill.zip`，或直接复制「发给豆包 / WorkBuddy 的一键提示词」。

### 方式二：接入标准 MCP Server（JSON-RPC 2.0 over stdio）
在 WorkBuddy / Claude Desktop / Cursor 的 MCP 配置中加入（完整路径可在 Web「Skill / MCP」页一键复制并点击「自检握手」）：
```json
{
  "mcpServers": {
    "year-in-ai-letter": {
      "command": "node",
      "args": ["/绝对路径/dist/mcp-server.js"]
    }
  }
}
```
内置 6 个标准工具：`scan_ai_memories`、`get_memory_context`、`import_external_memory`、`list_letter_templates`、`render_and_save_letter`、`illustrate_letter`。

---

## 隐私与安全设计

1. **严格只读源库**：所有 SQLite 数据库均以 `file:<path>?mode=ro` 只读 URI 模式访问，对超大库走索引与 `LIMIT`，绝不修改或锁死任何客户端数据。
2. **绝不绕过加密**：对加密/云端客户端明确标注状态，仅通过用户授权的 `imports/` 目录补全。
3. **本地 15 项强脱敏**：扫描产出 `data/full-corpus.json` 之前即完成全量密钥、密码、手机号、邮箱、IP 与本机用户名路径替换。
4. **本地密钥与 Git 隔离**：在设置页填入的自定义 API Key 以 `0o600` 权限保存在 `data/settings.json`，接口仅返回掩码；`.gitignore` 默认严格忽略 `.env*`、`data/`、`reports/`、`imports/`，防止个人记忆或密钥误提交。

---

## CLI 命令大全

```bash
# 全盘只读扫描（输出脱敏后的 data/full-corpus.json）
npm run extract:full

# 按数据源类别或名称筛选扫描
python3 scripts/extract_full.py --categories "coding,import"
python3 scripts/extract_full.py --sources "Claude Code,Devin CLI,Official Imports"
python3 scripts/extract_full.py --exclude "T3 Code,ZCode"

# 完整 Map-Reduce 流程：扫描 -> 建档 -> 写信 -> 渲染信纸 -> 归档
npm run review

# 快速重写（跳过全盘重扫 / 复用已有记忆档案）
npm run review:fast
node dist/run-letter.js --skip-extract --reuse-dossier --lang en --template en-kraft

# 宿主 AI 写完 Markdown 后直接命令行渲染艺术信纸
node dist/render-cli.js --list-templates
node dist/render-cli.js --input draft.md --template cn-guofeng --source "WorkBuddy"

# 启动标准 stdio MCP Server
npm run mcp
```

---

## 致谢与许可

- 更新记录见 [CHANGELOG.md](./CHANGELOG.md)
- 本项目基于 [MIT License](./LICENSE) 开源发布。

愿每一行曾被你认真追问过的文字，都在岁末回到你手中，化作下一年的光。
