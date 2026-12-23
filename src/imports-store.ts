// 管理 imports/ 手动导入目录与加密/云端 AI 工具引导提示词预设

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(currentDir, "..");
export const IMPORTS_DIR = path.join(PROJECT_ROOT, "imports");

// 单文件体积上限：5 MB
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

// 允许导入的文本与结构化导出扩展名
export const ALLOWED_IMPORT_EXTS = new Set([".json", ".jsonl", ".md", ".txt", ".csv"]);

export interface ImportGuidePreset {
  id: string;
  name: string;
  titleEn: string;
  sourceLabel: string;
  badge: string;
  badgeEn: string;
  exportTip: string;
  hintEn: string;
  suggestedFilename: string;
  prompt: string;
  promptEn: string;
}

export interface ImportFileMeta {
  sourceLabel: string;
  project?: string;
  date?: string;
  uploadedAt: string;
}

export interface ImportFileInfo {
  id: string;
  filename: string;
  sourceLabel: string;
  project: string;
  sizeBytes: number;
  uploadedAt: string;
  previewCount: number;
  previewText: string;
}

// 通用 2026 记忆导出引导提示词生成函数
function makeGuidePrompt(toolName: string): string {
  return `2026年快要结束了，我想把自己在「${toolName}」里这一年的对话记忆整理归档，用于生成我的 2026 年度长信。
请你尽可能完整地回顾我们在 2026 年的所有对话与记忆（不要只看最近几天），按以下结构用中文整理一份客观、详实的年度记忆清单（请直接输出纯 Markdown，方便我复制保存）：

# Source: ${toolName}

## 1. 这一年我持续推进过的主要项目与主题
- 按主题列出我做过的事、大致时间段、核心目标、反复攻克的难题与阶段进展。

## 2. 这一年我问过哪些五花八门的问题（按时间顺序）
- 尽量覆盖全年不同月份（工作、技术、创作、学习、生活决策、设备折腾、情绪吐槽等），每条用「- [YYYY-MM] 问题或事件简述」格式列出，越具体越好。

## 3. 你观察到的我的状态、坚持、执念与高光/疲惫时刻
- 列出几个你印象最深的瞬间、我的思考习惯、反复纠结的问题，以及你可能还没当面提醒过我的盲点。

（注意：请自动隐去我的手机号、真实密码、API Key 等隐私信息，不需要客套寒暄，尽量多保留真实具体的事件与提问细节。）`;
}

// 通用 2026 记忆导出引导提示词（英文版）
function makeGuidePromptEn(toolName: string): string {
  return `2026 is coming to a close, and I want to archive my full year of conversations with "${toolName}" so I can craft my 2026 Year-End Letter.
Please review our conversations and memories across the entire year of 2026 (do not focus only on the last few days), and output a thorough, candid, plain Markdown summary I can copy and import:

# Source: ${toolName}

## 1. Major Projects & Ongoing Themes This Year
- List the key projects, approximate timeframes, core goals, recurring technical or creative hurdles, and progress milestones.

## 2. Diverse Questions & Everyday Moments (Chronological)
- Cover as many months as possible across work, engineering, writing, learning, life decisions, hardware tinkering, and candid reflections. Format each item as "- [YYYY-MM] specific question or moment".

## 3. Observations, Persistence, Blind Spots & Turning Points
- Share the moments that stood out most, my recurring habits or tensions, highs and exhaustion points, and any honest blind spots you haven't explicitly pointed out yet.

(Privacy note: please omit phone numbers, passwords, API keys, and private credentials. Skip polite filler and keep concrete details.)`;
}

// 内置加密/云端工具引导提示词预设（中英双语）
export const IMPORT_GUIDE_PROMPTS: ImportGuidePreset[] = [
  {
    id: "doubao",
    name: "豆包 / 豆包办公（Doubao）",
    titleEn: "Doubao / DoubaoWork",
    sourceLabel: "Doubao",
    badge: "本地加密",
    badgeEn: "Encrypted",
    exportTip: "豆包客户端数据库本地加密无法直读。复制下方提示词发给豆包，把回复粘贴到下方保存为 doubao__2026-summary.md 即可。",
    hintEn: "Doubao's local database is encrypted and cannot be read directly. Copy the prompt below into Doubao and paste its Markdown reply here as doubao__2026-summary.md.",
    suggestedFilename: "doubao__2026-summary.md",
    prompt: makeGuidePrompt("豆包 Doubao"),
    promptEn: makeGuidePromptEn("Doubao"),
  },
  {
    id: "workbuddy",
    name: "WorkBuddy",
    titleEn: "WorkBuddy",
    sourceLabel: "WorkBuddy",
    badge: "办公补充",
    badgeEn: "Work Sync",
    exportTip: "除本机明文外，若还有云端或加密工作记录，可用此提示词导出补充摘要。",
    hintEn: "In addition to local plain-text logs, use this prompt to export supplemental cloud or encrypted workplace memories.",
    suggestedFilename: "workbuddy__2026-summary.md",
    prompt: makeGuidePrompt("WorkBuddy"),
    promptEn: makeGuidePromptEn("WorkBuddy"),
  },
  {
    id: "chatgpt",
    name: "ChatGPT（网页 / 桌面端）",
    titleEn: "ChatGPT (Web / Desktop)",
    sourceLabel: "ChatGPT",
    badge: "支持官方 JSON",
    badgeEn: "Official JSON",
    exportTip: "可直接上传官方导出的 conversations.json，或发送下方提示词把记忆总结保存为 Markdown。",
    hintEn: "Upload your official conversations.json export directly, or send the prompt below to export a Markdown year-in-review summary.",
    suggestedFilename: "chatgpt__2026-summary.md",
    prompt: makeGuidePrompt("ChatGPT"),
    promptEn: makeGuidePromptEn("ChatGPT"),
  },
  {
    id: "claude",
    name: "Claude（网页 / 桌面端）",
    titleEn: "Claude (Web / Desktop)",
    sourceLabel: "Claude",
    badge: "支持官方 JSON",
    badgeEn: "Official JSON",
    exportTip: "支持直接导入 Claude 官方导出的 JSON，也可用下方提示词快速汇总年度记忆。",
    hintEn: "Supports official Claude JSON exports directly, or use the prompt below to synthesize your 2026 memory highlights.",
    suggestedFilename: "claude__2026-summary.md",
    prompt: makeGuidePrompt("Claude"),
    promptEn: makeGuidePromptEn("Claude"),
  },
  {
    id: "gemini",
    name: "Gemini（网页 / macOS App）",
    titleEn: "Gemini (Web / macOS App)",
    sourceLabel: "Gemini",
    badge: "云端同步",
    badgeEn: "Cloud Sync",
    exportTip: "Gemini 网页及桌面端记录存放在云端，发送下方提示词导出 2026 年记忆汇总即可无缝并入全盘档案。",
    hintEn: "Gemini Web and desktop chats live in the cloud. Use this prompt to export a 2026 summary and merge it seamlessly into your archive.",
    suggestedFilename: "gemini__2026-summary.md",
    prompt: makeGuidePrompt("Gemini"),
    promptEn: makeGuidePromptEn("Gemini"),
  },
  {
    id: "kimi",
    name: "Kimi（月之暗面）",
    titleEn: "Kimi (Moonshot AI)",
    sourceLabel: "Kimi",
    badge: "云端对话",
    badgeEn: "Cloud Chat",
    exportTip: "复制提示词发给 Kimi 整理你在 2026 年的长文阅读、资料调研与日常提问。",
    hintEn: "Copy this prompt into Kimi to gather your 2026 long-form reading, research threads, and daily questions.",
    suggestedFilename: "kimi__2026-summary.md",
    prompt: makeGuidePrompt("Kimi"),
    promptEn: makeGuidePromptEn("Kimi"),
  },
  {
    id: "hark",
    name: "Hark / 其他通用 AI 助手",
    titleEn: "Hark / Any Other AI Assistant",
    sourceLabel: "Hark",
    badge: "通用导出",
    badgeEn: "Universal",
    exportTip: "适用于 Hark Web、Grok App、DeepSeek 网页版或任意云端 AI 助手的记忆汇总导出。",
    hintEn: "Works for Hark Web, Grok App, DeepSeek Web, or any other cloud AI assistant you talked with in 2026.",
    suggestedFilename: "hark__2026-summary.md",
    prompt: makeGuidePrompt("AI 助手"),
    promptEn: makeGuidePromptEn("AI Assistant"),
  },
];

// 确保 imports 目录存在
function ensureImportsDir(): void {
  fs.mkdirSync(IMPORTS_DIR, { recursive: true });
}

// 严格校验文件名，防止路径穿越、控制字符与非法扩展名
export function assertSafeImportFilename(rawFilename: string): string {
  const filename = String(rawFilename ?? "").trim();
  if (!filename) {
    throw new Error("文件名不能为空");
  }
  if (filename.length > 160) {
    throw new Error("文件名过长（最多 160 字符）");
  }
  if (
    filename.includes("..") ||
    filename.includes("/") ||
    filename.includes("\\") ||
    filename.includes("\0") ||
    filename.startsWith(".")
  ) {
    throw new Error("非法文件名：禁止包含路径分隔符、隐藏文件前缀或路径穿越字符");
  }
  if (filename.toLowerCase().endsWith(".meta.json")) {
    throw new Error("禁止直接操作元数据文件 (.meta.json)");
  }
  const ext = path.extname(filename).toLowerCase();
  if (!ALLOWED_IMPORT_EXTS.has(ext)) {
    throw new Error(`不支持的文件类型（${ext || "无扩展名"}），仅允许：.json, .jsonl, .md, .txt, .csv`);
  }
  // 二次路径锚定校验
  const resolved = path.resolve(IMPORTS_DIR, filename);
  const rootWithSep = path.resolve(IMPORTS_DIR) + path.sep;
  if (!resolved.startsWith(rootWithSep)) {
    throw new Error("非法文件路径");
  }
  return filename;
}

function getMetaPath(filename: string): string {
  return path.join(IMPORTS_DIR, `${filename}.meta.json`);
}

function readMeta(filename: string): ImportFileMeta | null {
  const metaPath = getMetaPath(filename);
  if (!fs.existsSync(metaPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(metaPath, "utf-8")) as ImportFileMeta;
  } catch {
    return null;
  }
}

// 估算导入文件的大致条目数与预览摘要
function inspectPreview(filePath: string, ext: string): { count: number; preview: string } {
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    const preview = raw.replace(/\s+/g, " ").trim().slice(0, 140);
    if (ext === ".json") {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return { count: parsed.length, preview };
      if (parsed && typeof parsed === "object") {
        const arr = parsed.conversations || parsed.items || parsed.messages || parsed.questions;
        if (Array.isArray(arr)) return { count: arr.length, preview };
        return { count: Object.keys(parsed).length, preview };
      }
      return { count: 1, preview };
    }
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 2);
    return { count: lines.length, preview };
  } catch {
    return { count: 0, preview: "" };
  }
}

// 列出所有已手动导入的文件
export function listImports(): ImportFileInfo[] {
  ensureImportsDir();
  const entries = fs.readdirSync(IMPORTS_DIR, { withFileTypes: true });
  const results: ImportFileInfo[] = [];

  for (const ent of entries) {
    if (!ent.isFile()) continue;
    const name = ent.name;
    if (name.startsWith(".") || name.toLowerCase().endsWith(".meta.json")) continue;
    const ext = path.extname(name).toLowerCase();
    if (!ALLOWED_IMPORT_EXTS.has(ext)) continue;

    const fullPath = path.join(IMPORTS_DIR, name);
    const stat = fs.statSync(fullPath);
    const meta = readMeta(name);
    const { count, preview } = inspectPreview(fullPath, ext);
    const inferredLabel = name.includes("__") ? name.split("__")[0] : "手动导入";

    results.push({
      id: name,
      filename: name,
      sourceLabel: meta?.sourceLabel || inferredLabel,
      project: meta?.project || "",
      sizeBytes: stat.size,
      uploadedAt: meta?.uploadedAt || stat.mtime.toISOString(),
      previewCount: count,
      previewText: preview,
    });
  }

  return results.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

export interface SaveImportInput {
  filename: string;
  content: string;
  sourceLabel?: string;
  project?: string;
  date?: string;
}

// 保存手动导入文件与对应元数据
export function saveImportFile(input: SaveImportInput): ImportFileInfo {
  ensureImportsDir();
  const filename = assertSafeImportFilename(input.filename);
  const content = typeof input.content === "string" ? input.content : "";
  if (!content.trim()) {
    throw new Error("导入内容不能为空");
  }
  const byteLen = Buffer.byteLength(content, "utf-8");
  if (byteLen > MAX_IMPORT_BYTES) {
    throw new Error(`文件体积超过限制（最大 ${(MAX_IMPORT_BYTES / 1024 / 1024).toFixed(0)} MB）`);
  }

  const filePath = path.join(IMPORTS_DIR, filename);
  fs.writeFileSync(filePath, content, { encoding: "utf-8", mode: 0o600 });

  const uploadedAt = new Date().toISOString();
  const sourceLabel = (input.sourceLabel || "").trim() || (filename.includes("__") ? filename.split("__")[0] : "手动导入");
  const project = (input.project || "").trim();
  const date = (input.date || "").trim();

  const meta: ImportFileMeta = {
    sourceLabel,
    ...(project ? { project } : {}),
    ...(date ? { date } : {}),
    uploadedAt,
  };
  fs.writeFileSync(getMetaPath(filename), JSON.stringify(meta, null, 2), { encoding: "utf-8", mode: 0o600 });

  const ext = path.extname(filename).toLowerCase();
  const { count, preview } = inspectPreview(filePath, ext);

  return {
    id: filename,
    filename,
    sourceLabel,
    project,
    sizeBytes: byteLen,
    uploadedAt,
    previewCount: count,
    previewText: preview,
  };
}

// 安全删除导入文件及对应 .meta.json
export function deleteImportFile(rawFilename: string): boolean {
  ensureImportsDir();
  const filename = assertSafeImportFilename(rawFilename);
  const filePath = path.join(IMPORTS_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return false;
  }
  fs.unlinkSync(filePath);
  const metaPath = getMetaPath(filename);
  if (fs.existsSync(metaPath)) {
    fs.unlinkSync(metaPath);
  }
  return true;
}
