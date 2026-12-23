# 标准化 AI 记忆导入格式规范 (`standard-schema.md`)

本规范定义 `<app_root>/imports/` 目录接受的标准记忆格式，所有文件均可被 `scripts/extract_imports.py` 自动解析并执行 15 项本地正则隐私脱敏。

---

## 1. 文件命名约定（推荐）

采用 `<来源标识>__<简短描述>.<扩展名>` 命名，解析器会自动识别来源标签并在加密客户端列表中标注「已通过手动导入补全」：

- 豆包：`doubao__2026-summary.md`
- DoubaoWork：`doubaowork__2026-summary.md`
- WorkBuddy：`workbuddy__2026-summary.md`
- ChatGPT：`chatgpt__conversations.json` 或 `chatgpt__2026-summary.md`
- Claude：`claude__2026-export.json` 或 `claude__2026-summary.md`
- Gemini：`gemini__2026-summary.md`
- Kimi：`kimi__2026-summary.md`
- Hark：`hark__2026-summary.md`

可选同名元数据文件 `<filename>.meta.json`（由 Web 端上传时自动生成）：
```json
{
  "sourceLabel": "doubao",
  "project": "导入·豆包",
  "date": "2026-12-23",
  "uploadedAt": "2026-12-23T12:00:00Z"
}
```

---

## 2. 推荐格式一：Markdown 总结（`.md` / `.txt`）

最适合豆包、WorkBuddy、Kimi、Gemini、Hark 等对话助手直接归纳输出。支持 YAML frontmatter 或 `# Source:` 标头，按月份/主题分节，列表项会自动拆分为独立记忆条目，标题中的 `2026年X月` 或 `YYYY-MM` 会自动继承为条目日期：

```markdown
---
source: doubao
date: 2026-12-20
---

# Source: 豆包

## 2026年5月 · 创作与个人项目
- 讨论自动创作 AI 音乐项目的整体架构，希望歌词更有真实人文温度而不是套路押韵。
- 反复打磨无限画布小工具的交互细节，纠结自由度与简洁度如何取舍。

## 2026年8月 · 生活与家庭碎片
- 规划暑期避开人流的自然探索路线，希望多留一些安静陪伴的时间。
- 研究家庭影音与本地归档方案，关注长期离线可读性。

## 2026年11月 · 高光、疲惫与反复出现的困惑
- 在多线并行推进项目时多次提到「想放手给自动化，但又担心细节失控」的焦虑。
- 对文字 MUD 与视频创作保持持续热情，常在深夜切换思维寻找灵感。
```

---

## 3. 推荐格式二：标准 JSON / JSONL（`.json` / `.jsonl`）

### 3.1 自定义标准 JSON 数组或包装对象
支持顶层为数组，或包含 `items` / `conversations` / `messages` / `questions` 的对象：

```json
{
  "items": [
    {
      "date": "2026-06-15",
      "project": "个人知识库",
      "title": "跨设备长期归档原则",
      "prompt": "怎样让跨设备的笔记和对话记忆在十年后依然可读且不依赖单一云厂商？",
      "summary": "明确偏好纯文本 Markdown 与开放格式，重视数据自主权。"
    }
  ]
}
```

### 3.2 官方导出包原生兼容
- **ChatGPT 官方导出 `conversations.json`**：自动解析 `title`、`create_time` 与 `mapping` 树中 `author.role === "user"` 的提问文本。
- **Claude 官方导出 JSON**：自动解析 `name`、`created_at` 与 `chat_messages` 中 `sender === "human"` 的文本。

### 3.3 JSONL（每行一条 JSON）
```jsonl
{"role":"user","date":"2026-09-12","project":"视频创作","text":"想把以前拍的短视频素材剪成一支 120 秒电影感回忆短片，请帮我规划叙事结构。"}
{"role":"summary","date":"2026-10-03","project":"生活记录","text":"多次询问健康检查报告指标解读与作息调整建议。"}
```

---

## 4. 推荐格式三：CSV 表格（`.csv`）

首行为表头（大小写不敏感），支持任意子集列：
- 正文列：`text` / `prompt` / `question` / `content` / `message` / `summary`
- 标题列：`title` / `topic`
- 日期列：`date` / `created_at` / `timestamp` / `time`（推荐 `YYYY-MM-DD`）
- 项目/来源列：`project` / `source` / `category`

```csv
date,project,title,text
2026-07-10,家庭账本,年度支出复盘,帮我整理一下家庭固定开支和储蓄比例建议
2026-11-18,个人创作,长信结构讨论,怎样写一封不像周报、真正有温度的年度复盘长信？
```

---

## 5. 输出前自检清单

1. **只保留真实记忆**：聚焦用户的真实提问、项目脉络、观点变化、生活与创作碎片，删除纯寒暄（如“你好”“继续”）和冗长代码粘贴。
2. **禁止泄露敏感信息**：不要输出任何真实密码、API Key、Token、手机号、邮箱、公网 IP 或本机绝对用户名路径。
3. **单条长度适中**：每条建议控制在 20～200 字之间，信息密度高且保留具体细节，避免空洞套话。
