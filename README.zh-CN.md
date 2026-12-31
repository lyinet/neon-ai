<div align="center">

<img src="https://img.shields.io/badge/2026-岁末来信_·_私人手札工坊-a8422b?style=for-the-badge&labelColor=27201b" alt="2026 岁末来信" />

# 2026 岁末来信 · 私人手札工坊

**Year-in-AI Letter · Local-First Personal AI Memory Workshop**

> *见字如面，把这一年写给未来的自己。*  
> 一个**本地优先、零工具排行腔、支持零 API Key 宿主 AI 协作**的个人 AI 年度长信与记忆手札开源工坊。

<p>
  <a href="https://github.com/lyinet/neon-ai/stargazers"><img src="https://img.shields.io/github/stars/lyinet/neon-ai?style=flat-square&color=a8422b" alt="GitHub Stars" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-2c6e56?style=flat-square" alt="License MIT" /></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 18" />
  <img src="https://img.shields.io/badge/Python-%3E%3D3.10_stdlib-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python >= 3.10" />
  <img src="https://img.shields.io/badge/OS-macOS_%7C_Windows_%7C_Linux-4e433a?style=flat-square" alt="Cross Platform" />
  <img src="https://img.shields.io/badge/Protocol-MCP_%7C_Agent_Skill-9b6a1e?style=flat-square" alt="MCP & Agent Skill" />
  <img src="https://img.shields.io/badge/API_Key-Optional_(Zero--Key)-2c6e56?style=flat-square" alt="Zero API Key Supported" />
</p>

<p>
  <a href="./README.md">English</a> ·
  <strong>简体中文</strong> ·
  <a href="#-一行一键安装">一键安装</a> ·
  <a href="#-界面实拍画廊">界面实拍</a> ·
  <a href="#-零-api-key-接入指南">零 API Key</a> ·
  <a href="#-架构与隐私防线">隐私与架构</a> ·
  <a href="./CHANGELOG.md">更新日志</a>
</p>

<br />

<img src="./docs/screenshots/poster-studio.jpg" width="92%" alt="金句分享海报工坊实拍预览" />

<sub><em>▲ 内置 2x 高清金句分享海报工坊：自动提炼长信金句、复刻国风宣纸与朱砂印章，可选融合 AI 专属插画一键导出 PNG。</em></sub>

</div>

<br />

## ⚡ 一行一键安装

环境要求：**Node.js `>= 18`**（运行测试需 Node.js `>= 24`，见[运行测试](#-运行测试)）· **Python `>= 3.10`**（仅使用标准库，无需 `pip install`）。

### macOS / Linux 一行安装并启动

```bash
curl -fsSL https://raw.githubusercontent.com/lyinet/neon-ai/main/install.sh | bash
```

### Windows PowerShell 一行安装并启动

```powershell
irm https://raw.githubusercontent.com/lyinet/neon-ai/main/install.ps1 | iex
```

> 两个脚本均支持**无 Git 环境**（自动下载 GitHub 压缩包），会自动安装至 `~/.year-in-ai-letter`、安装依赖、完成编译、注册 `year-letter` 快捷命令并自动打开浏览器欢迎引导页。

### 更多启动方式

- **`npx` 免安装直启：**
  ```bash
  npx github:lyinet/neon-ai --welcome
  ```
- **小白双击启动（GitHub Releases）：** 前往 [Releases](https://github.com/lyinet/neon-ai/releases) 下载预编译压缩包，解压后双击 `start-mac.command`（macOS）或 `start-windows.bat`（Windows）。
- **让你的 AI 助手一句话安装：** 直接把下面这句话发给 **Claude Code、WorkBuddy、Cursor 或 Codex**：
  > *「帮我克隆 https://github.com/lyinet/neon-ai，执行 `npm install && npm run build`，运行 `bash skill/year-in-ai-letter/install.sh` 安装 `year-in-ai-letter` Skill，然后用 `node dist/cli.js --welcome` 启动打开。」*
- **手动克隆：**
  ```bash
  git clone https://github.com/lyinet/neon-ai.git
  cd neon-ai
  npm install && npm run build
  npm run doctor   # 运行跨平台环境体检
  npm run cli      # 自动挑选空闲端口（3000..3030）并打开默认浏览器
  ```

> **提示**：`.env.local` 为**完全可选项**。如果你使用零 API Key Skill / MCP 或本机已登录的 CLI，无需填写任何密钥即可直接上手；如需接入 Neon AI Gateway 或自定义 Postgres 归档，可参考 `.env.example` 复制为 `.env.local`。

---

## ✨ 为什么做这个项目？

年终总结常常沦为冰冷的数字战报：*“你今年调用了 1,248 次模型，排名前三的助手是……”*  
可真正值得留在岁末的，从来不是你敲了多少次回车，而是**你这一年到底在为哪些事反复较劲、深夜问过什么奇思妙想、在哪个瞬间突然释然、又在哪里藏着连自己都没察觉的疲惫。**

| 常见的“年度战报” | 2026 岁末来信 · 私人手札工坊 |
| :--- | :--- |
| 📊 统计“哪个工具用了多少次” | ✉️ 串联全年项目、跨界好奇心、情绪起伏与盲点，像老朋友深夜写来一封 **3000～5000 字** 的真话长信 |
| ☁️ 需要把聊天记录全上传给第三方网站 | 🛡️ **严格只读本地扫描 + 15 项本地正则脱敏**，原始记录与密钥永不出本机 |
| 🔑 必须懂 API Key、中转站、模型配置 | 🔌 支持 **Agent Skill 与标准 MCP Server**，零 API Key 直接借用本机豆包 / WorkBuddy / Claude 写信 |
| 📄 一份干巴巴的 Markdown 列表 | 🖋️ **7 套中英文艺术手写信纸** + **AI 现场制模** + **火漆信封拆封** + **2x 金句海报** + **2027 时间胶囊** |

---

## 🎬 一键回顾动画

**一键回顾**用 16 幕动画（约 4–6 分钟）串起这一年的对话。你可以看到最活跃的时段、常用的工具、年度 token 总账（按月、按客户端、按归一后的模型族拆分，缓存读取与新输入 + 输出分开列出）、互动规模（轮数、会话数、助手回复数、工具动作数）、节奏与主力、用 AI 做过的项目、月度记忆，以及首尾两次提问的变化。加入信件摘录后，还能看到年度称号和年度主题。界面首次启动默认为英文，切换到简体中文或繁體中文后会记住选择。

1. 在主界面点击**一键回顾**。没有手工统计文件时，应用会从已有本地扫描结果和同年信件生成 `data/stats.json`。要得到完整的会话、提问轮数与工具动作数，请先运行 `python3 scripts/recap_activity.py --year <年份>`（或 `npm run recap:activity -- --year <年份>`）。Token 用量有两种口径：优先读取本机 Magpie 账本并在界面标明来源；读不到时退回本地会话记录口径，并在界面明确标注「覆盖不全」。也可打开 [recap-demo.html](./recap-demo.html)，点击**选择 stats.json** 载入自己的统计文件。详见[数据与语音设置](./recap/README.md)。
2. 在**脱敏预览**中可逐项隐藏内容（项目卡、月度卡、Token 用量、画像、信件摘录等），再点击**播放年度回顾**。播放过程中可点击盾牌重新选择。
3. 播放结束后点击**保存海报 (PNG)**，下载 1080 × 1920 竖版海报。海报显示你发出的消息数、活跃天数和最长连续提问天数。年度称号、年度主题、画像评语和明年寄语仅在有内容且已勾选时显示。

**语音模型**可在**设置 → 回顾语音模型**中选择**回顾配音模式**：**静音（仅字幕，默认）**（无人声也不自动播放音乐，播放时每一幕的全部字幕会以完整段落显示并逐句高亮当前句）、**本地人声旁白**（配轻柔背景音乐）或**仅背景音乐**（无人声，完整画面文字）。播报音源可选浏览器本地语音、**Pokka Mini**（**bgub/pokka**，已实测可离线合成；需在应用的 Python 环境运行 `python -m pip install pokka-tts`）、**NeuTTS Mini 1**（**neuphonic/neutts-mini-1**，官方仓库需 Hugging Face 授权且为 GGUF 格式，本地播报可填写兼容导出仓库）或兼容 OpenAI 的语音服务。两个本地模型默认从 Hugging Face 官方源下载，也可切换可选镜像源 hf-mirror.com。保存后重新打开回顾。人声不可用时会自动改为仅背景音乐并显示完整画面文字。 背景音乐由浏览器在本地用 Web Audio 实时合成，不下载音频文件、不访问网络；播放器右上角可一键开关，分幕目录里可调节音量。本地模型需要[匹配的 Python 运行环境](./recap/README.md)。独立打开的文件默认使用静音与完整画面文字。

**隐私说明**　请使用已脱敏的摘录。取消勾选的内容不会出现在动画、字幕、旁白或海报中。浏览器在本地生成 PNG。只有在预览中为本次播放授权后，第三方语音服务才会收到确认过的旁白。分享前请再检查海报。

<p align="center">
  <img src="./docs/screenshots/recap-demo.png" width="300" alt="一键回顾演示海报，含虚拟年度称号、年度主题和活跃数据" />
</p>

---

## 📸 界面实拍画廊

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/hero-letter.jpg" alt="复古牛皮纸英文定论信" /><br />
      <sub><strong>复古牛皮纸 · 2026 英文定论信</strong><br />Caveat 手写体、无缝双语菜单与信纸自动联动</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/envelope-unseal.jpg" alt="复古火漆信封拆封仪式" /><br />
      <sub><strong>复古火漆信封 · 拆封仪式</strong><br />3D 浮雕朱砂火漆印，轻触启封丝滑展信</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/welcome-zh.jpg" alt="双语欢迎引导页中文版" /><br />
      <sub><strong>欢迎引导页（中文模式）</strong><br />东方宣纸 × 西方羊皮纸，一眼进入手札氛围</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/welcome-en.jpg" alt="双语欢迎引导页英文版" /><br />
      <sub><strong>欢迎引导页（英文模式）</strong><br />点击卡片即刻切换全站界面、信纸与默认提示词</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="./docs/screenshots/stationery-workshop.jpg" width="96%" alt="7 套艺术信纸模板工坊与多模型 AI 配置" /><br />
      <sub><strong>信纸模板工坊 · AI 魔法工作室 · 四角色多模型配置</strong><br />内置 7 套中英文艺术手写信纸，支持自然语言现场制模，写作 / 整理 / 制模 / 生图四角色自由混搭</sub>
    </td>
  </tr>
</table>

### 🖥️ 应用界面一览（中文界面）

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/workshop-home.png" alt="岁末来信工坊主界面与合成示例长信" /><br />
      <sub><strong>手札工坊主界面</strong><br />合成示例长信渲染在国风宣纸笺上，支持信纸切换与一键操作</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/letter-preview.png" alt="中文长信专注读信视图" /><br />
      <sub><strong>专注读信视图</strong><br />无干扰阅读长信，支持打印、Markdown 下载与金句海报</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/settings-ai-models.png" alt="多模型 AI 配置与可搜索中转站模型列表" /><br />
      <sub><strong>多模型 AI 配置</strong><br />兼容中转站地址、已保存密钥掩码状态与可搜索的模型列表（合成示例）</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/recap-cover.png" alt="Year in AI 一键回顾封面与虚构演示数据" /><br />
      <sub><strong>Year in AI · 封面</strong><br />16 幕一键回顾、脱敏预览与虚构演示数据</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/recap-token-ledger.png" alt="年度 token 总账分幕" /><br />
      <sub><strong>年度 Token 总账分幕</strong><br />缓存读取与新输入 + 输出分开列出（虚构演示数据）</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/recap-rhythm.png" alt="提问来源分布分幕" /><br />
      <sub><strong>提问来源分布</strong><br />动画回顾中的客户端占比分幕（虚构演示数据）</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/recap-silent-subtitles.png" alt="静音字幕分幕" /><br />
      <sub><strong>静音 · 仅字幕</strong><br />默认配音模式下完整画面文字与当前句高亮（虚构演示数据）</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/terminal-cli.png" alt="终端中 npm test 全部通过的输出" /><br />
      <sub><strong>测试套件</strong><br />终端运行 <code>npm test</code> 全部通过</sub>
    </td>
  </tr>
</table>

---

## 🖋️ 7 套内置中英文艺术手写信纸

| 模板名称 | 风格 | 纸张与排版亮点 | 适用语言 |
| :--- | :--- | :--- | :---: |
| **国风宣纸笺** (`cn-guofeng`) | 东方古典 | 暖宣肌理、朱砂双边框、角花纹饰、竖版篆印 | 中文 |
| **经典方格稿纸** (`cn-gaozhi`) | 复古稿纸 | 逐字精准锁格对齐、淡青墨格线、首行空两格 | 中文 |
| **素雅横线信纸** (`cn-classic`) | 书信经典 | 像素级贴线排版（插入插画后永不跑线） | 中文 |
| **手写墨笺** (`cn-handwriting`) | 水墨棉纸 | 温润棉纸毛边、行楷手写体、留白呼吸感 | 中文 |
| **羊皮纸手札** (`en-parchment`) | 欧美复古 | 焦边古卷肌理、铜金双框、3D 火漆印章 | 英文 |
| **复古牛皮纸信笺** (`en-kraft`) | 手作手账 | 纤维牛皮纸、车缝虚线边框、Caveat 英文手写体 | 英文 |
| **简约亚麻信纸** (`en-linen`) | 现代极简 | 精细亚麻纹理、深靛墨色、花体标题与印记 | 英文 |

> 觉得 7 套还不够？在 **「设置 → AI 信纸魔法工作室」** 中用一句话描述（例如：*“敦煌飞天暗金宣纸风”* 或 *“Victorian typewriter dossier”*），即可由 AI 现场生成并经安全清洗后加入画廊。

---

## 🔌 零 API Key 接入指南

没有 API Key、不懂配中转站？通过标准协议直接借用你本机已登录的 AI 助手（**豆包、WorkBuddy、Claude Code、Cursor、Codex、Antigravity、OpenCode**）：

### 方案 A：一键安装标准 Agent Skill（`year-in-ai-letter`）

启动 Web 页面后进入 **「Skill / MCP」** 标签页，一键安装到本机已检测到的全部客户端，或在终端执行：

```bash
# 预览本机可安装的客户端目录
bash skill/year-in-ai-letter/install.sh --dry-run

# 自动安装到已检测到的全部客户端
bash skill/year-in-ai-letter/install.sh
```

也可以在网页端直接下载 `year-in-ai-letter-skill.zip`，或一键复制内置的「发给豆包 / WorkBuddy 的白话提示词」。

### 方案 B：接入标准 MCP Server（JSON-RPC 2.0 over stdio）

在 WorkBuddy / Claude Desktop / Cursor 等客户端配置中添加（完整绝对路径可在 Web「Skill / MCP」页一键复制并在线握手自检）：

```json
{
  "mcpServers": {
    "year-in-ai-letter": {
      "command": "node",
      "args": ["/你的项目路径/dist/mcp-server.js"]
    }
  }
}
```

已暴露的 **6 个标准 MCP 工具**：

| 工具名 | 能力说明 |
| :--- | :--- |
| `scan_ai_memories` | 只读扫描本机 20+ AI 客户端与 `imports/`，本地脱敏更新语料库 |
| `get_memory_context` | 读取全年脱敏项目、月度脉络与写信灵魂提示词，供宿主 AI 零密钥执笔 |
| `import_external_memory` | 将豆包 / WorkBuddy / ChatGPT 等导出的年度总结安全存入 `imports/` |
| `list_letter_templates` | 返回全部 7 套内置艺术信纸及自定义 AI 模板元数据 |
| `render_and_save_letter` | 将宿主 AI 写好的长信渲染为精美信纸 HTML 并尝试归档 Postgres |
| `illustrate_letter` | 按信纸风格自动绘制 1～3 张氛围插画并重新嵌入信纸 |

---

## 🏗️ 架构与隐私防线

```mermaid
flowchart LR
  A["本机 20+ AI 客户端<br/>(严格 mode=ro 只读)"] --> C["15 项本地正则脱敏<br/>(密钥/密码/手机/邮箱/路径)"]
  B["加密/云端平台<br/>(豆包/ChatGPT 手动导入)"] --> C
  C --> D["Map 阶段<br/>项目记忆卡 & 月度时间轴"]
  D --> E["Reduce 阶段<br/>中英文 2026 定论长信"]
  E --> F["7 套手写信纸 & AI 插画<br/>(含 2x 金句海报 / 火漆封缄)"]
  F --> G["本地 HTML/MD 珍藏<br/>(可选 Postgres & 2027 胶囊)"]
```

### 15 项本地隐私脱敏防线

所有文本在写入语料库或发送给任何模型之前，均在本地自动擦除并替换：

- **凭证与密钥**：`sk-` / `ghp_` / `AIza` / `AKIA` 等 API Key、Bearer Token、JWT、数据库连接串、`sshpass`、显式与无前缀服务器密码
- **个人身份与网络**：11 位手机号、电子邮箱、IPv4 地址、32+ 位长哈希
- **本机路径**：macOS `/Users/<name>`、Linux `/home/<name>`、Windows `C:\Users\<name>` / `AppData\Local\Temp` 全部归一化脱敏

> **绝不绕过加密**：对本地加密或纯云端客户端明确标注为 `encrypted`，仅通过用户授权导出至 `imports/` 目录的内容补全。自定义 API Key 以 `0o600` 权限保存在本地 `data/settings.json`，接口仅返回掩码；`.gitignore` 默认严格拦截 `.env*`、`data/`、`reports/`、`imports/`、`.neon`。

---

## 🌐 跨平台与支持客户端矩阵

| 平台 | 运行时与浏览器唤起 | 扫描路径适配 |
| :--- | :--- | :--- |
| **macOS** | `python3` / `open` / `start-mac.command` | `~/Library/Application Support`、`~/.local/share` |
| **Windows** | `python` → `py -3` / `cmd start` / `start-windows.bat` | `%APPDATA%`、`%LOCALAPPDATA%`、盘符编码目录与反斜杠兼容 |
| **Linux** | `python3` / `xdg-open` / `npm run cli` | `~/.config`、`~/.local/share` |

<details>
<summary><strong>点击展开：支持的 20+ 本机 AI 客户端与手动导入清单</strong></summary>

<br />

- **本地只读自动扫描（SQLite `mode=ro` & 流式 JSONL）**：Claude Code、Devin CLI、Cursor、Codex、OpenCode、Trae CN、WorkBuddy、Phanthy Code、T3 Code、Antigravity、Gemini CLI、DeepSeek Harness、MimoCode、CodeArts、Pi、ZCode、LobeHub、OpenBot、Qoder、Qoder CN、Kiro、Qwen Code、Grok CLI。
- **加密 / 纯云端手动导入（内置 7 套中英文一键引导提示词）**：豆包（Doubao）、DoubaoWork、ChatGPT、Claude、Gemini、Kimi、Hark（支持 `.json` 官方导出、`.jsonl`、`.md`、`.txt`、`.csv` 拖拽导入）。

</details>

<details>
<summary><strong>点击展开：完整 CLI 命令大全</strong></summary>

```bash
# 全盘只读扫描（输出脱敏后的 data/full-corpus.json）
npm run extract:full

# 按数据源类别或名称筛选扫描
python3 scripts/extract_full.py --categories "coding,import"
python3 scripts/extract_full.py --sources "Claude Code,Devin CLI,Official Imports"
python3 scripts/extract_full.py --exclude "T3 Code,ZCode"

# 完整 Map-Reduce 流程：扫描 -> 建档 -> 写信 -> 渲染信纸 -> 归档
npm run review

# 快速重写（跳过重扫 / 复用已有全量记忆档案生成英文定论信）
npm run review:fast
node dist/run-letter.js --skip-extract --reuse-dossier --lang en --template en-kraft

# 宿主 AI 写完 Markdown 后直接命令行渲染艺术信纸
node dist/render-cli.js --list-templates
node dist/render-cli.js --input draft.md --template cn-guofeng --source "WorkBuddy"

# 启动主 CLI（支持 --port / --no-open / --welcome / --lang / --doctor / --mcp / --scan）
node dist/cli.js --help

# 启动标准 stdio MCP Server
npm run mcp
```

</details>

---

## 🧪 运行测试

测试需要 **Node.js `>= 24`**：`tests/*.test.mjs` 直接导入 `src/*.ts`，依赖 Node 内置的 TypeScript 类型剥离（无需额外加载器或预编译）。测试只使用合成夹具与本机临时目录，不会读取真实会话记录或密钥。

```bash
npm test                                  # 一次跑完 tests/*.test.mjs
python3 tests/recap-voice-python.py       # 回顾语音 Python 脚本测试
python3 tests/recap-activity-python.py    # 回顾活动聚合 Python 脚本测试
npm run build                             # TypeScript 编译并生成 dist/
```

---

## 🤝 参与贡献与许可

- 欢迎通过 [GitHub Issues](https://github.com/lyinet/neon-ai/issues) 反馈新 AI 客户端的本地目录路径、分享你设计的艺术信纸配色，或提交 Pull Request。
- 版本更新记录详见 [CHANGELOG.md](./CHANGELOG.md)。
- 本项目基于 [MIT License](./LICENSE) 开源发布。

<div align="center">

<br />

*愿每一行曾被你认真追问过的文字，都在岁末回到你手中，化作下一年的光。*

如果这个小工坊打动了你，欢迎点一颗 **⭐ Star**，也欢迎在新年到来前写下属于你的那封信。

</div>
