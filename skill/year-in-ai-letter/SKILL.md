---
name: year-in-ai-letter
description: 用于个人 AI 年度总结、撰写《2026 年度长信》、只读扫描本机多源 AI 对话记录、整理豆包/WorkBuddy/ChatGPT/Claude/Gemini/Kimi 等平台的年度提问并导出标准记忆数据，以及零 API Key 由当前宿主 AI 亲自写信并渲染 7 套中英文艺术手写体/方格稿纸/宣纸/羊皮纸信纸。触发词：年度总结、AI年度长信、岁末来信、扫描本机AI记录、整理豆包年度提问、WorkBuddy年度总结、生成手写信纸。
---

# 岁末来信 · 个人 AI 记忆扫描与年度长信 Skill (`year-in-ai-letter`)

本 Skill 让任何支持 Agent Skill 或 MCP 的 AI 客户端（**WorkBuddy、豆包、Claude Code、Codex、Cursor、Antigravity、OpenCode** 等），都可以安全、只读地汇总用户的全年 AI 记忆，并且**无需额外配置任何 API Key**，直接利用你（当前宿主 AI）自身的能力，产出标准化的记忆导入数据或写出一封有温度、有深度的《2026 年度长信》并渲染成博物馆级艺术信纸。

---

## 定位项目根目录 (`<app_root>`)

执行本地命令前，按以下优先级确定项目根目录 `<app_root>`：
1. 读取本 Skill 同级目录下的 `APP_ROOT.txt`（由安装器自动写入）；
2. 读取环境变量 `YEAR_LETTER_APP_ROOT`；
3. 若当前工作目录包含 `scripts/extract_full.py` 与 `package.json`，即以当前目录作为 `<app_root>`；
4. 若均未找到（例如在纯云端对话窗口如豆包网页版中运行），则采用「纯对话导出模式」（直接向用户输出标准 Markdown/JSON 文本供复制上传）。

---

## 核心隐私与安全红线（严禁违反）

1. **严格只读原则**：对本机所有 AI 客户端的 SQLite 库与 JSONL 日志一律只读访问，绝不修改、清理或锁死任何源数据。
2. **禁止绕过加密或抓取凭证**：对于加密或纯云端客户端（如豆包、DoubaoWork、Gemini macOS、Hark Web、Grok Bot App），**绝不尝试解密数据库、读取钥匙串或抓取浏览器 Cookie**；应通过工作流 A 由用户授权导出或对话总结补全。
3. **强制隐私脱敏**：严禁在导出的记忆文件或最终长信中保留任何 API Key（`sk-`/`ghp_`/`AIza`/`AKIA` 等）、Bearer Token、JWT、数据库连接串、服务器密码、11 位手机号、邮箱地址、IPv4 地址或本机绝对用户主目录路径（`/Users/<name>` 统一替换为 `~`）。

---

## 工作流 A：输出标准记忆数据（全盘扫描 / 加密工具补全）

当用户希望「扫描本机 AI 记录」或「把我在豆包 / WorkBuddy / ChatGPT 里聊过的 2026 年内容导出成标准格式」时执行：

### 路径 A1：本机多源只读扫描（支持 shell 的客户端）
在 `<app_root>` 执行：
```bash
python3 <app_root>/scripts/extract_full.py
```
按需筛选数据源或类别（大小写不敏感）：
```bash
# 仅扫描代码与手动导入源
python3 <app_root>/scripts/extract_full.py --categories "coding,import"
# 仅扫描指定工具 / 排除指定工具
python3 <app_root>/scripts/extract_full.py --sources "Claude Code,WorkBuddy,Official Imports"
python3 <app_root>/scripts/extract_full.py --exclude "T3 Code,ZCode"
```
扫描结果会自动脱敏并写入 `<app_root>/data/full-corpus.json`。

### 路径 A2：豆包 / WorkBuddy / 云端助手的标准化记忆导出
若你本身就是运行在云端或本地加密客户端中的助手，请结合你所能访问的历史记忆或当前上下文，严格按照 [references/standard-schema.md](references/standard-schema.md) 的规范整理用户 2026 年的真实记忆（按时间或项目分段，涵盖：真实提问、推进的项目、工作与生活碎片、反复出现的执念/困惑与高光时刻，并完成脱敏）：
- **若已接入 MCP**：直接调用 `import_external_memory({ sourceLabel, filename, content, project })` 写入导入目录；
- **若有本地文件写入权限**：直接写入 `<app_root>/imports/<source>__2026-summary.md`（如 `doubao__2026-summary.md`、`workbuddy__2026-summary.md`）；
- **若在纯云端网页/App**：直接输出标准 Markdown 代码块，提示用户复制到 Web 小程序「手动导入」页上传即可与本机全盘记忆合并。

---

## 工作流 B：零 API Key 由当前宿主 AI 亲自写信并渲染艺术信纸

当用户希望「免配 API Key 直接帮我写 2026 年度长信并排版成手写信纸」时执行：

### 路径 B1：优先走标准 MCP 工具链（若当前宿主已连接 `year-letter-mcp`）
1. 调用 `scan_ai_memories` 刷新本机全盘脱敏语料（可传 `categories`/`sources`/`exclude`）；
2. 调用 `get_memory_context({ language: "zh" })` 获取脱敏后的全年项目、月度脉络与完整写信提示；
3. 调用 `list_letter_templates` 查看可选的 7 套内置及自定义信纸模板；
4. **由你（当前宿主 AI）亲自撰写完整《2026 年度长信》**（严格遵守下方「写信灵魂与红线」）；
5. 调用 `render_and_save_letter({ markdown, templateId, source })` 一步保存 `.md`、渲染精美艺术信纸 `.html` 并自动归档；
6. 若用户需要插画，再按需调用 `illustrate_letter({ templateId, maxImages: 2 })`。

### 路径 B2：纯本地 Skill 模式（未接 MCP，仅通过 Shell）
1. 执行全盘只读扫描：
   ```bash
   python3 <app_root>/scripts/extract_full.py
   ```
2. 只读查看 `<app_root>/data/full-corpus.json`（若存在 `<app_root>/data/memory-dossier-2026.json` 可优先结合阅读，覆盖全年所有活跃月份与核心项目，**切忌只看最近几天**）；
3. **由你（当前宿主 AI）亲自撰写完整《2026 年度长信》**，保存至临时 Markdown 文件（如 `/tmp/letter-2026-draft.md`）；
4. 调用命令行渲染器生成艺术信纸并归档：
   ```bash
   # 查看全部可用信纸模板
   node <app_root>/dist/render-cli.js --list-templates

   # 渲染信纸并归档（--source 填入当前宿主名，如 WorkBuddy / Claude Code / Cursor / 豆包）
   node <app_root>/dist/render-cli.js \
     --input /tmp/letter-2026-draft.md \
     --template cn-guofeng \
     --source "WorkBuddy"
   ```
   - 如需一并生成专属插画，可追加 `--illustrate`（需已配置生图角色）；
   - 也支持通过标准输入管道传入：`cat draft.md | node <app_root>/dist/render-cli.js --input - --template en-parchment --source "Claude Code"`；
   - 渲染完成后，向用户展示生成的 HTML 本地路径（`<app_root>/reports/letter-2026.html`）与预览链接（`http://localhost:3000/reports/letter-2026.html?template=<id>`）。

---

## 内置 7 套艺术信纸模板速查

| 模板 ID | 风格名称 | 语言 | 视觉特色 |
| --- | --- | --- | --- |
| `cn-guofeng` | 国风宣纸笺 | 中文 | 暖黄宣纸肌理、朱红双框四角角花、竖排朱砂阳文方印 |
| `cn-gaozhi` | 经典方格稿纸 | 中文 | 浅绿真方格稿纸、行距精准贴格、楷书手写感 |
| `cn-classic` | 素雅横线信纸 | 中文 | 象牙白横线信纸、精准贴线排版、左侧朱红竖线 |
| `cn-handwriting` | 手写墨笺 | 中文 | 暖灰棉宣肌理、舒展洒脱的中文手写体 |
| `en-parchment` | 羊皮纸手札 | 英文 | 做旧焦边羊皮纸、古典双线边框、3D 立体火漆蜡印 |
| `en-kraft` | 复古牛皮纸信笺 | 英文 | 牛皮纸纤维颗粒、深咖墨色、自然英文手写体 |
| `en-linen` | 简约亚麻信纸 | 英文 | 高定微织亚麻纸、深藏青钢笔墨水、优雅花体标题 |

---

## 写信灵魂与质量红线（宿主 AI 撰写必读）

- **体裁与语气**：写一封真正写给用户的、属于 2026 年的私人深度长信（中文目标 **3000～5000 字**；英文目标 **1800～3000 词**），像一位默默陪你走过一整年的老朋友深夜长谈——温暖、克制、真诚、有洞察。
- **全面覆盖全年**：串联全年不同月份、不同项目与跨领域提问（工程、创作、生活琐事、学习与折腾），呈现人的节奏变化、反复出现的坚持与焦虑、高光与疲惫，给出真诚的肯定、未察觉的盲点提醒甚至温和的反驳。
- **善用 Markdown 层次**：自然分段，适当使用 `##` 小节标题、**关键句加粗（`**...**`）**、以及 `> ...` 引用金句，方便信纸排版呈现呼吸感。
- **严禁出现的内容**：
  - 绝不统计「某个 AI 工具/智能体用了多少次」「代码提交排行榜」「Prompt 次数榜单」；
  - 绝不写成冰冷的工作周报、OKR 汇报、PPT 大纲或生硬 Markdown 表格；
  - 绝不编造语料中不存在的经历，如实感知并温柔提及已存在的盲区（如未导入的加密端记录）。
