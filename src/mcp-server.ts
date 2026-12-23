#!/usr/bin/env node
// 标准 MCP Server（JSON-RPC 2.0 over stdio），零新增依赖，供 WorkBuddy/Claude/Cursor/Codex 等直接调用

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

// 🚨 在任何业务模块（含 dotenv）加载之前，立即隔离 stdout！
// 确保 stdout 仅输出合法的 JSON-RPC 2.0 行，一切日志与第三方输出全部重定向至 stderr。
const rawStdoutWrite = process.stdout.write.bind(process.stdout);
const writeStderr = (...args: unknown[]) => {
  const line = args
    .map((a) => (typeof a === "string" ? a : a instanceof Error ? a.stack || a.message : JSON.stringify(a)))
    .join(" ");
  process.stderr.write(`${line}\n`);
};

process.stdout.write = ((chunk: string | Uint8Array, encoding?: unknown, cb?: unknown) => {
  if (typeof encoding === "function") {
    return process.stderr.write(chunk, encoding as (err?: Error | null) => void);
  }
  return process.stderr.write(
    chunk,
    encoding as BufferEncoding | undefined,
    cb as ((err?: Error | null) => void) | undefined
  );
}) as typeof process.stdout.write;

console.log = writeStderr;
console.info = writeStderr;
console.warn = writeStderr;
console.debug = writeStderr;

// 专用于发送纯净 JSON-RPC 2.0 消息行到真实 stdout
function sendJsonRpc(message: Record<string, unknown>): void {
  rawStdoutWrite(`${JSON.stringify(message)}\n`);
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(currentDir, "..");
const CORPUS_PATH = path.join(PROJECT_ROOT, "data", "full-corpus.json");
const DOSSIER_PATH = path.join(PROJECT_ROOT, "data", "memory-dossier-2026.json");
const REPORTS_DIR = path.join(PROJECT_ROOT, "reports");
const LETTER_MD_PATH = path.join(REPORTS_DIR, "letter-2026.md");
const LETTER_HTML_PATH = path.join(REPORTS_DIR, "letter-2026.html");

const SUPPORTED_PROTOCOLS = new Set(["2024-11-05", "2025-03-26"]);

// 6 个暴露给宿主 AI 客户端的标准 MCP 工具定义
const MCP_TOOLS = [
  {
    name: "scan_ai_memories",
    description:
      "只读扫描本机多个 AI 客户端与 imports/ 手动导入目录中的 2026 年对话记忆，自动脱敏并更新 data/full-corpus.json。",
    inputSchema: {
      type: "object",
      properties: {
        categories: {
          type: "array",
          items: { type: "string" },
          description: "可选分类筛选：coding / chat / import / encrypted",
        },
        sources: {
          type: "array",
          items: { type: "string" },
          description: "可选仅扫描指定数据源名称列表",
        },
        exclude: {
          type: "array",
          items: { type: "string" },
          description: "可选排除的数据源名称列表",
        },
      },
    },
  },
  {
    name: "get_memory_context",
    description:
      "获取已脱敏的 2026 全年项目、月度记忆脉络及完整写信指导提示词，供当前宿主 AI 零 API Key 直接撰写年度长信。",
    inputSchema: {
      type: "object",
      properties: {
        language: {
          type: "string",
          enum: ["zh", "en"],
          description: "期望写信语言：zh（中文，默认）或 en（英文）",
        },
        maxChars: {
          type: "number",
          description: "可选返回文本最大字符数限制（默认 28000）",
        },
      },
    },
  },
  {
    name: "import_external_memory",
    description:
      "将豆包、WorkBuddy、ChatGPT、Claude 等加密或云端 AI 工具整理的 2026 年度记忆写入标准 imports/ 目录（含文件名安全校验）。",
    inputSchema: {
      type: "object",
      required: ["sourceLabel", "content"],
      properties: {
        sourceLabel: {
          type: "string",
          description: "来源标签，如 Doubao / WorkBuddy / ChatGPT / Claude / Gemini",
        },
        filename: {
          type: "string",
          description: "可选文件名（如 doubao__2026-summary.md），留空时自动安全生成",
        },
        content: {
          type: "string",
          description: "导出的 Markdown / JSON / JSONL / TXT / CSV 记忆内容",
        },
        project: {
          type: "string",
          description: "可选归属项目标签",
        },
      },
    },
  },
  {
    name: "list_letter_templates",
    description: "列出全部 7 套内置中英文手写体/国风/稿纸/羊皮纸/牛皮纸/亚麻信纸模板及用户自定义模板。",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "render_and_save_letter",
    description:
      "将宿主 AI 撰写的 2026 年度长信 Markdown 渲染为精美艺术信纸版 HTML，保存至 reports/ 并尝试归档 Postgres。",
    inputSchema: {
      type: "object",
      required: ["markdown"],
      properties: {
        markdown: {
          type: "string",
          description: "完整年度长信 Markdown 正文（至少 20 字）",
        },
        templateId: {
          type: "string",
          description: "信纸模板 ID（如 cn-guofeng / cn-gaozhi / cn-classic / cn-handwriting / en-parchment / en-kraft / en-linen）",
        },
        source: {
          type: "string",
          description: "可选标注写信宿主来源，如 WorkBuddy / Claude Code / Codex / Doubao",
        },
      },
    },
  },
  {
    name: "illustrate_letter",
    description: "为当前 reports/letter-2026.md 生成专属氛围插画并按指定信纸模板重新渲染 HTML。",
    inputSchema: {
      type: "object",
      properties: {
        templateId: {
          type: "string",
          description: "重渲染使用的信纸模板 ID",
        },
        maxImages: {
          type: "number",
          description: "最多生成的插画数量（1～3，默认 2）",
        },
      },
    },
  },
];

function toStringArray(val: unknown): string[] | undefined {
  if (!Array.isArray(val)) return undefined;
  const list = val.map((x) => (typeof x === "string" ? x.trim() : "")).filter(Boolean);
  return list.length ? list : undefined;
}

function makeSafeImportFilename(sourceLabel: string): string {
  const slug =
    sourceLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "external";
  return `${slug}__2026-summary.md`;
}

function readJsonIfExists<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as T;
  } catch {
    return null;
  }
}

function toolTextResult(payload: unknown, isError = false) {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload, null, 2);
  return {
    content: [{ type: "text", text }],
    ...(isError ? { isError: true } : {}),
  };
}

// 启动 MCP Server（动态导入业务模块，彻底杜绝顶层 dotenv 污染 stdout）
async function main(): Promise<void> {
  await import("./env.js");
  const [{ getSql }, { saveImportFile }, { illustrateLetterMarkdown, runFullExtraction }, { buildStandalonePackPrompt }, { getTemplateById, listTemplates, renderTemplateLetterHtml }] =
    await Promise.all([
      import("./db.js"),
      import("./imports-store.js"),
      import("./letter-pipeline.js"),
      import("./letter-prompt.js"),
      import("./templates.js"),
    ]);

  type FullCorpus = import("./letter-prompt.js").FullCorpus;
  type MemoryDossier = import("./letter-prompt.js").MemoryDossier;

  async function saveToPostgresOptional(params: {
    modelLabel: string;
    totalSources: number;
    totalProjects: number;
    totalItems: number;
    markdown: string;
  }): Promise<{ savedToDb: boolean; id?: string }> {
    try {
      const sql = getSql();
      if (!sql) return { savedToDb: false };
      await sql`
        CREATE TABLE IF NOT EXISTS annual_reports (
          id BIGSERIAL PRIMARY KEY,
          year INTEGER NOT NULL,
          model TEXT NOT NULL,
          total_agents INTEGER NOT NULL,
          total_sessions INTEGER NOT NULL,
          total_messages INTEGER NOT NULL,
          markdown_report TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      const rows = (await sql`
        INSERT INTO annual_reports (year, model, total_agents, total_sessions, total_messages, markdown_report)
        VALUES (
          ${2026},
          ${params.modelLabel},
          ${params.totalSources},
          ${params.totalProjects},
          ${params.totalItems},
          ${params.markdown}
        )
        RETURNING id
      `) as Array<{ id: string | number }>;
      return {
        savedToDb: true,
        id: rows?.[0]?.id !== undefined ? String(rows[0].id) : undefined,
      };
    } catch (err) {
      writeStderr(`[mcp] Postgres 归档跳过：${err instanceof Error ? err.message : String(err)}`);
      return { savedToDb: false };
    }
  }

  async function handleToolCall(name: string, args: Record<string, unknown>) {
    switch (name) {
      case "scan_ai_memories": {
        const categories = toStringArray(args.categories);
        const sources = toStringArray(args.sources);
        const exclude = toStringArray(args.exclude);
        await runFullExtraction(
          (stage, detail) => writeStderr(`[mcp:scan:${stage}] ${detail}`),
          { categories, selectedSources: sources, excludeSources: exclude }
        );
        const corpus = readJsonIfExists<FullCorpus>(CORPUS_PATH);
        if (!corpus) {
          return toolTextResult({ ok: false, error: "扫描完成但未找到 data/full-corpus.json" }, true);
        }
        return toolTextResult({
          ok: true,
          dateRange: corpus.dateRange,
          totalSourcesExtracted: corpus.totalSourcesExtracted,
          totalProjects: corpus.totalProjects,
          totalItems: corpus.totalItems,
          sourcesScanned: corpus.sourcesScanned,
          topProjects: (corpus.projects || []).slice(0, 15).map((p) => ({
            project: p.project,
            itemCount: p.itemCount,
            dateRange: p.dateRange,
          })),
        });
      }

      case "get_memory_context": {
        const language: "zh" | "en" = args.language === "en" ? "en" : "zh";
        const maxChars =
          typeof args.maxChars === "number" && Number.isFinite(args.maxChars)
            ? Math.max(2000, Math.min(80_000, Math.floor(args.maxChars)))
            : 28_000;
        const corpus = readJsonIfExists<FullCorpus>(CORPUS_PATH);
        if (!corpus) {
          return toolTextResult(
            { ok: false, error: "尚未找到 data/full-corpus.json，请先调用 scan_ai_memories。" },
            true
          );
        }
        const dossier = readJsonIfExists<MemoryDossier>(DOSSIER_PATH);
        let promptText = buildStandalonePackPrompt(corpus, dossier, undefined, language);
        let truncated = false;
        if (promptText.length > maxChars) {
          promptText = `${promptText.slice(0, maxChars)}\n\n（已按 maxChars=${maxChars} 截断，请基于以上记忆脉络直接撰写完整长信。）`;
          truncated = true;
        }
        return toolTextResult({
          ok: true,
          language,
          dateRange: corpus.dateRange,
          totalProjects: corpus.totalProjects,
          totalItems: corpus.totalItems,
          hasDossier: Boolean(dossier),
          truncated,
          contextPrompt: promptText,
        });
      }

      case "import_external_memory": {
        const sourceLabel = typeof args.sourceLabel === "string" ? args.sourceLabel.trim() : "";
        const content = typeof args.content === "string" ? args.content : "";
        if (!sourceLabel) {
          return toolTextResult({ ok: false, error: "sourceLabel 不能为空" }, true);
        }
        const filename =
          typeof args.filename === "string" && args.filename.trim()
            ? args.filename.trim()
            : makeSafeImportFilename(sourceLabel);
        const project = typeof args.project === "string" ? args.project.trim() : undefined;
        const saved = saveImportFile({ filename, content, sourceLabel, project });
        return toolTextResult({
          ok: true,
          file: saved,
          nextStep: "可继续调用 scan_ai_memories 将新导入记忆合并进 data/full-corpus.json。",
        });
      }

      case "list_letter_templates": {
        const templates = listTemplates().map((t) => ({
          id: t.id,
          name: t.name,
          locale: t.locale,
          category: t.category,
          description: t.description,
          builtin: t.builtin,
        }));
        return toolTextResult({ ok: true, count: templates.length, templates });
      }

      case "render_and_save_letter": {
        const markdown = typeof args.markdown === "string" ? args.markdown.trim() : "";
        if (markdown.length < 20) {
          return toolTextResult(
            { ok: false, error: "markdown 正文过短（至少需要 20 个字符）" },
            true
          );
        }
        const templateId =
          typeof args.templateId === "string" && args.templateId.trim()
            ? args.templateId.trim()
            : undefined;
        const source =
          typeof args.source === "string" && args.source.trim() ? args.source.trim() : "MCP Host";

        const tpl = getTemplateById(templateId);
        const corpus = readJsonIfExists<FullCorpus>(CORPUS_PATH);
        const generatedAt = new Date().toISOString();
        const totalSources = corpus?.totalSourcesExtracted ?? 0;
        const totalProjects = corpus?.totalProjects ?? 0;
        const totalItems = corpus?.totalItems ?? 0;
        const dateRange = corpus?.dateRange ?? { min: "2026-01-01", max: "2026-12-31" };

        fs.mkdirSync(REPORTS_DIR, { recursive: true });
        fs.writeFileSync(LETTER_MD_PATH, markdown, "utf-8");

        const html = renderTemplateLetterHtml({
          letterMarkdown: markdown,
          template: tpl,
          model: source,
          generatedAt,
          totalSources,
          totalProjects,
          totalItems,
          dateRange,
        });
        fs.writeFileSync(LETTER_HTML_PATH, html, "utf-8");

        const dbRes = await saveToPostgresOptional({
          modelLabel: `mcp:${source}`,
          totalSources,
          totalProjects,
          totalItems,
          markdown,
        });

        return toolTextResult({
          ok: true,
          templateId: tpl.id,
          templateName: tpl.name,
          mdPath: LETTER_MD_PATH,
          htmlPath: LETTER_HTML_PATH,
          previewUrl: `http://localhost:3000/reports/letter-2026.html?template=${encodeURIComponent(tpl.id)}`,
          savedToDb: dbRes.savedToDb,
          ...(dbRes.id ? { id: dbRes.id } : {}),
        });
      }

      case "illustrate_letter": {
        if (!fs.existsSync(LETTER_MD_PATH)) {
          return toolTextResult(
            { ok: false, error: "尚未找到 reports/letter-2026.md，请先生成或渲染长信。" },
            true
          );
        }
        const templateId =
          typeof args.templateId === "string" && args.templateId.trim()
            ? args.templateId.trim()
            : undefined;
        const maxImages =
          typeof args.maxImages === "number" && Number.isFinite(args.maxImages)
            ? Math.max(1, Math.min(3, Math.floor(args.maxImages)))
            : 2;

        const currentMd = fs.readFileSync(LETTER_MD_PATH, "utf-8");
        const illustrated = await illustrateLetterMarkdown(currentMd, {
          templateId,
          maxImages,
          onProgress: (stage, detail) => writeStderr(`[mcp:illustrate:${stage}] ${detail}`),
        });

        fs.writeFileSync(LETTER_MD_PATH, illustrated.markdown, "utf-8");
        const tpl = getTemplateById(templateId);
        const corpus = readJsonIfExists<FullCorpus>(CORPUS_PATH);
        const html = renderTemplateLetterHtml({
          letterMarkdown: illustrated.markdown,
          template: tpl,
          model: "mcp:illustrated",
          generatedAt: new Date().toISOString(),
          totalSources: corpus?.totalSourcesExtracted ?? 0,
          totalProjects: corpus?.totalProjects ?? 0,
          totalItems: corpus?.totalItems ?? 0,
          dateRange: corpus?.dateRange ?? { min: "2026-01-01", max: "2026-12-31" },
        });
        fs.writeFileSync(LETTER_HTML_PATH, html, "utf-8");

        return toolTextResult({
          ok: true,
          templateId: tpl.id,
          imageCount: illustrated.images.length,
          images: illustrated.images,
          htmlPath: LETTER_HTML_PATH,
          previewUrl: `http://localhost:3000/reports/letter-2026.html?template=${encodeURIComponent(tpl.id)}`,
        });
      }

      default:
        return toolTextResult({ ok: false, error: `未知工具：${name}` }, true);
    }
  }

  async function handleRequest(rawLine: string): Promise<void> {
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    let msg: JsonRpcRequest;
    try {
      msg = JSON.parse(trimmed) as JsonRpcRequest;
    } catch {
      sendJsonRpc({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error: invalid JSON" },
      });
      return;
    }

    const { id, method, params } = msg;
    const hasId = id !== undefined;

    if (!method || typeof method !== "string") {
      if (hasId) {
        sendJsonRpc({
          jsonrpc: "2.0",
          id,
          error: { code: -32600, message: "Invalid Request: missing method" },
        });
      }
      return;
    }

    // 通知类消息无需响应
    if (!hasId || method.startsWith("notifications/")) {
      return;
    }

    if (method === "initialize") {
      const requested = typeof params?.protocolVersion === "string" ? params.protocolVersion : "";
      const protocolVersion = SUPPORTED_PROTOCOLS.has(requested) ? requested : "2024-11-05";
      sendJsonRpc({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: { tools: {} },
          serverInfo: {
            name: "year-in-ai-letter-mcp",
            version: "1.0.0",
          },
        },
      });
      return;
    }

    if (method === "ping") {
      sendJsonRpc({ jsonrpc: "2.0", id, result: {} });
      return;
    }

    if (method === "tools/list") {
      sendJsonRpc({ jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } });
      return;
    }

    if (method === "tools/call") {
      const toolName = typeof params?.name === "string" ? params.name : "";
      const toolArgs =
        params?.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {};
      try {
        const result = await handleToolCall(toolName, toolArgs);
        sendJsonRpc({ jsonrpc: "2.0", id, result });
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        writeStderr(`[mcp:error] 工具 ${toolName} 失败：${detail}`);
        sendJsonRpc({
          jsonrpc: "2.0",
          id,
          result: toolTextResult({ ok: false, error: detail }, true),
        });
      }
      return;
    }

    sendJsonRpc({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  }

  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  // 跟踪在途请求，确保客户端发完消息关闭 stdin 后不会提前强杀未完成的异步工具调用
  let inFlight = 0;
  let stdinClosed = false;
  const maybeExit = () => {
    if (stdinClosed && inFlight === 0) {
      process.exit(0);
    }
  };

  rl.on("line", (line) => {
    inFlight += 1;
    void handleRequest(line).finally(() => {
      inFlight -= 1;
      maybeExit();
    });
  });

  rl.on("close", () => {
    stdinClosed = true;
    maybeExit();
  });
}

main().catch((err) => {
  writeStderr(`[mcp:fatal] ${err instanceof Error ? err.stack || err.message : String(err)}`);
  process.exit(1);
});
