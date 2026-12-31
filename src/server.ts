import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createVoiceService } from "./voice.js";
import { localRequest, serveRecap } from "./recap.js";
import { askAi } from "./ai.js";
import {
  detectLocalClis,
  loadMaskedSettings,
  loadSettings,
  saveSettings,
  testRoleConnection,
  type RoleKey,
} from "./ai-providers.js";
import { listOpenAiModels, RelayModelsError } from "./relay-models.js";
import {
  createCapsule,
  listCapsules,
  removeCapsule,
} from "./capsules-store.js";
import {
  ensureChatLogsTable,
  getAnnualReportById,
  getLatestAnnualReport,
  getSql,
  listAnnualReports,
} from "./db.js";
import { DEFAULT_MODEL, FALLBACK_MODEL, MAP_MODEL, getEnvStatus } from "./env.js";
import {
  IMPORT_GUIDE_PROMPTS,
  deleteImportFile,
  listImports,
  saveImportFile,
} from "./imports-store.js";
import {
  buildSkillZipBuffer,
  getIntegrationsOverview,
  installSkillToTargets,
  testMcpServer,
  uninstallSkillFromTarget,
} from "./integrations-store.js";
import {
  illustrateLetterMarkdown,
  runLetterPipeline,
  type FullCorpus,
  type MemoryDossier,
} from "./letter-pipeline.js";
import { buildStandalonePackPrompt, getDefaultLetterPrompt } from "./letter-prompt.js";
import { buildSoulPortrait } from "./portrait.js";
import {
  deleteCustomTemplate,
  generateTemplateWithAi,
  getTemplateById,
  listTemplates,
  renderTemplateLetterHtml,
} from "./templates.js";

const PORT = Number(process.env.PORT || 3000);
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(currentDir, "..");
const PUBLIC_DIR = path.join(PROJECT_ROOT, "public");
const CORPUS_PATH = path.join(PROJECT_ROOT, "data", "full-corpus.json");
const DOSSIER_PATH = path.join(PROJECT_ROOT, "data", "memory-dossier-2026.json");
const LETTER_MD_PATH = path.join(PROJECT_ROOT, "reports", "letter-2026.md");
const LETTER_HTML_PATH = path.join(PROJECT_ROOT, "reports", "letter-2026.html");
const IMAGES_DIR = path.join(PROJECT_ROOT, "reports", "images");

interface ReviewTaskLog {
  time: string;
  stage: string;
  detail: string;
}

interface ReviewResultMeta {
  id?: string;
  model: string;
  mapModel: string;
  templateId?: string;
  templateName?: string;
  language?: "zh" | "en";
  generatedAt: string;
  totalSources: number;
  totalProjects: number;
  totalItems: number;
  dateRange: { min: string; max: string };
  mdPath: string;
  htmlPath: string;
  savedToDb: boolean;
  charCount: number;
}

interface ReviewTaskStatus {
  running: boolean;
  stage: string;
  detail: string;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  logs: ReviewTaskLog[];
  lastResultMeta: ReviewResultMeta | null;
}

const reviewStatus: ReviewTaskStatus = {
  running: false,
  stage: "idle",
  detail: "就绪",
  startedAt: null,
  finishedAt: null,
  error: null,
  logs: [],
  lastResultMeta: null,
};

function appendStatusLog(stage: string, detail: string) {
  reviewStatus.stage = stage;
  reviewStatus.detail = detail;
  reviewStatus.logs.push({ time: new Date().toISOString(), stage, detail });
  if (reviewStatus.logs.length > 40) {
    reviewStatus.logs.splice(0, reviewStatus.logs.length - 40);
  }
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload, null, 2));
}

function requireLocalRequest(req: http.IncomingMessage, res: http.ServerResponse): boolean {
  if (localRequest(req)) return true;
  res.writeHead(403).end();
  return false;
}

function readBody(req: http.IncomingMessage, maxBytes = 1_000_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("请求体超过允许大小限制"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
    req.on("error", reject);
  });
}

function readJsonFile<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as T;
  } catch {
    return null;
  }
}

// 安全返回 public/ 下的指定静态文件
function servePublicFile(
  res: http.ServerResponse,
  filename: "index.html" | "styles.css" | "app.js" | "i18n.js" | "poster.js" | "voice.js" | "relay-models.js",
  contentType: string
) {
  const fullPath = path.resolve(PUBLIC_DIR, filename);
  if (!fullPath.startsWith(path.resolve(PUBLIC_DIR) + path.sep) || !fs.existsSync(fullPath)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(`找不到静态资源 public/${filename}`);
    return;
  }
  res.writeHead(200, { "Content-Type": contentType, "Cache-Control": "no-store" });
  res.end(fs.readFileSync(fullPath, "utf-8"));
}

// 粗略判断正文是否以中文为主（用于未拆分双语后缀时的向后兼容兜底）
function detectContentLang(markdown: string): "zh" | "en" {
  const cjk = (markdown.match(/[\u4e00-\u9fff]/g) || []).length;
  return cjk >= 30 ? "zh" : "en";
}

function readLocalLetterInfo() {
  if (!fs.existsSync(LETTER_MD_PATH)) {
    return {
      exists: false,
      markdown: "",
      updatedAt: null as string | null,
      htmlExists: fs.existsSync(LETTER_HTML_PATH),
    };
  }
  const stat = fs.statSync(LETTER_MD_PATH);
  return {
    exists: true,
    markdown: fs.readFileSync(LETTER_MD_PATH, "utf-8"),
    updatedAt: stat.mtime.toISOString(),
    htmlExists: fs.existsSync(LETTER_HTML_PATH),
  };
}

// 按语言读取 reports/letter-2026-{zh|en}.md（带对 reports/letter-2026.md 的兼容兜底）
function readLangLetterInfo(lang: "zh" | "en") {
  const mdPath = path.join(PROJECT_ROOT, "reports", `letter-2026-${lang}.md`);
  const htmlPath = path.join(PROJECT_ROOT, "reports", `letter-2026-${lang}.html`);
  if (fs.existsSync(mdPath)) {
    const stat = fs.statSync(mdPath);
    return {
      exists: true,
      markdown: fs.readFileSync(mdPath, "utf-8"),
      updatedAt: stat.mtime.toISOString(),
      htmlExists: fs.existsSync(htmlPath),
    };
  }
  const fallback = readLocalLetterInfo();
  if (fallback.exists && detectContentLang(fallback.markdown) === lang) {
    return fallback;
  }
  return {
    exists: false,
    markdown: "",
    updatedAt: null as string | null,
    htmlExists: false,
  };
}

function parseStringArray(val: unknown): string[] | undefined {
  if (!Array.isArray(val)) return undefined;
  const arr = val
    .map((x) => (typeof x === "string" ? x.trim() : ""))
    .filter(Boolean);
  return arr.length ? arr : undefined;
}

const VALID_ROLES = new Set<RoleKey>(["writer", "mapper", "template", "image"]);

const serveVoice = createVoiceService(PROJECT_ROOT, localRequest);
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const { pathname } = url;

  if (pathname === "/api/voice" || pathname.startsWith("/api/voice/")) {
    await serveVoice(req, res, pathname);
    return;
  }
  if (req.method === "GET" && pathname === "/voice.js") {
    servePublicFile(res, "voice.js", "application/javascript; charset=utf-8");
    return;
  }
  if (req.method === "GET" && (pathname === "/recap-demo.html" || pathname === "/stats.json")) {
    await serveRecap(req, res, PROJECT_ROOT, pathname);
    return;
  }

  // 1. 静态页面与前端资源（严格限定 public/）
  if (req.method === "GET" && pathname === "/") {
    servePublicFile(res, "index.html", "text/html; charset=utf-8");
    return;
  }
  if (req.method === "GET" && pathname === "/styles.css") {
    servePublicFile(res, "styles.css", "text/css; charset=utf-8");
    return;
  }
  if (req.method === "GET" && pathname === "/app.js") {
    servePublicFile(res, "app.js", "application/javascript; charset=utf-8");
    return;
  }
  if (req.method === "GET" && pathname === "/i18n.js") {
    servePublicFile(res, "i18n.js", "application/javascript; charset=utf-8");
    return;
  }
  if (req.method === "GET" && pathname === "/poster.js") {
    servePublicFile(res, "poster.js", "application/javascript; charset=utf-8");
    return;
  }
  if (req.method === "GET" && pathname === "/relay-models.js") {
    servePublicFile(res, "relay-models.js", "application/javascript; charset=utf-8");
    return;
  }

  // 安全返回本地生成的插图文件 reports/images/<filename>
  const imgMatch = pathname.match(/^\/reports\/images\/([a-zA-Z0-9._-]+)$/);
  if (req.method === "GET" && imgMatch) {
    if (!requireLocalRequest(req, res)) return;
    const filename = imgMatch[1];
    if (!/\.(png|jpe?g|webp)$/i.test(filename) || filename.includes("..")) {
      sendJson(res, 400, { error: "非法图片文件名" });
      return;
    }
    const fullPath = path.resolve(IMAGES_DIR, filename);
    if (!fullPath.startsWith(path.resolve(IMAGES_DIR) + path.sep) || !fs.existsSync(fullPath)) {
      sendJson(res, 404, { error: "图片不存在" });
      return;
    }
    const ext = path.extname(filename).toLowerCase();
    const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    res.writeHead(200, { "Content-Type": mime, "Cache-Control": "public, max-age=86400" });
    res.end(fs.readFileSync(fullPath));
    return;
  }

  // 一键给当前最新长信生成 2 张专属插图并重新渲染独立信纸 HTML
  if (req.method === "POST" && pathname === "/api/images/illustrate") {
    try {
      const raw = await readBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const local = readLocalLetterInfo();
      const baseMarkdown =
        typeof body.markdown === "string" && body.markdown.trim()
          ? body.markdown.trim()
          : local.markdown;
      if (!baseMarkdown) {
        sendJson(res, 400, { error: "当前还没有可配图的长信正文" });
        return;
      }
      const settings = loadMaskedSettings();
      const templateId =
        typeof body.templateId === "string" && body.templateId.trim()
          ? body.templateId.trim()
          : settings.defaultTemplateId;
      const maxImages =
        typeof body.maxImages === "number" && body.maxImages >= 1 && body.maxImages <= 3
          ? Math.floor(body.maxImages)
          : 2;

      const illRes = await illustrateLetterMarkdown(baseMarkdown, { templateId, maxImages });
      fs.mkdirSync(path.dirname(LETTER_MD_PATH), { recursive: true });
      fs.writeFileSync(LETTER_MD_PATH, illRes.markdown, "utf-8");

      const corpus = readJsonFile<FullCorpus>(CORPUS_PATH);
      const tpl = getTemplateById(templateId);
      const html = renderTemplateLetterHtml({
        letterMarkdown: illRes.markdown,
        template: tpl,
        model: settings.image.model,
        generatedAt: new Date().toISOString(),
        totalSources: corpus?.totalSourcesExtracted ?? 0,
        totalProjects: corpus?.totalProjects ?? 0,
        totalItems: corpus?.totalItems ?? 0,
        dateRange: corpus?.dateRange ?? { min: "2026-01-01", max: "2026-12-31" },
      });
      fs.writeFileSync(LETTER_HTML_PATH, html, "utf-8");

      sendJson(res, 200, {
        ok: true,
        markdown: illRes.markdown,
        images: illRes.images,
        imageModel: settings.image.model,
      });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 2. 独立信纸 HTML（支持 ?lang=en|zh 与 ?template=<id> 实时重渲染）与 Markdown 下载
  if (req.method === "GET" && pathname === "/reports/letter-2026.html") {
    if (!requireLocalRequest(req, res)) return;
    const requestedTpl = url.searchParams.get("template")?.trim() || "";
    const langParam = url.searchParams.get("lang")?.trim().toLowerCase();
    const requestedLang: "zh" | "en" | null =
      langParam === "en" ? "en" : langParam === "zh" ? "zh" : null;

    if (!requestedTpl && !requestedLang && fs.existsSync(LETTER_HTML_PATH)) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(fs.readFileSync(LETTER_HTML_PATH, "utf-8"));
      return;
    }

    if (!requestedTpl && requestedLang) {
      const langHtmlPath = path.join(PROJECT_ROOT, "reports", `letter-2026-${requestedLang}.html`);
      if (fs.existsSync(langHtmlPath)) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(fs.readFileSync(langHtmlPath, "utf-8"));
        return;
      }
    }

    const local = requestedLang ? readLangLetterInfo(requestedLang) : readLocalLetterInfo();
    let letterMarkdown = local.markdown;
    if (!letterMarkdown && !requestedLang) {
      try {
        const latestDb = await getLatestAnnualReport();
        if (latestDb) letterMarkdown = latestDb.markdown_report;
      } catch {
        // 忽略数据库不可用，继续走 404 判定
      }
    }
    if (!letterMarkdown) {
      sendJson(res, 404, { error: "尚未生成对应语言的年度长信内容" });
      return;
    }

    const corpus = readJsonFile<FullCorpus>(CORPUS_PATH);
    const settings = loadMaskedSettings();
    const fallbackTpl = requestedLang === "en" ? "en-kraft" : settings.defaultTemplateId;
    const tpl = getTemplateById(requestedTpl || fallbackTpl);
    const html = renderTemplateLetterHtml({
      letterMarkdown,
      template: tpl,
      model: reviewStatus.lastResultMeta?.model || settings.writer.model || DEFAULT_MODEL,
      generatedAt: local.updatedAt || new Date().toISOString(),
      totalSources: corpus?.totalSourcesExtracted ?? 0,
      totalProjects: corpus?.totalProjects ?? 0,
      totalItems: corpus?.totalItems ?? 0,
      dateRange: corpus?.dateRange ?? { min: "2026-01-01", max: "2026-12-31" },
    });
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
    return;
  }

  if (req.method === "GET" && pathname === "/reports/letter-2026.md") {
    if (!requireLocalRequest(req, res)) return;
    const langParam = url.searchParams.get("lang")?.trim().toLowerCase();
    const requestedLang: "zh" | "en" | null =
      langParam === "en" ? "en" : langParam === "zh" ? "zh" : null;
    const info = requestedLang ? readLangLetterInfo(requestedLang) : readLocalLetterInfo();
    if (!info.exists || !info.markdown) {
      sendJson(res, 404, { error: "尚未生成对应语言的 Markdown 长信" });
      return;
    }
    const dlName = requestedLang ? `letter-2026-${requestedLang}.md` : "letter-2026.md";
    res.writeHead(200, {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${dlName}"`,
    });
    res.end(info.markdown);
    return;
  }

  // 3. 原有健康检查、日志与模型测试接口
  if (req.method === "GET" && pathname === "/health") {
    const env = getEnvStatus();
    let dbVersion: string | null = null;
    let dbError: string | null = null;
    try {
      const sql = getSql();
      if (sql) {
        const rows = await sql`SELECT version()`;
        dbVersion = String(rows[0]?.version ?? "");
      }
    } catch (err) {
      dbError = err instanceof Error ? err.message : String(err);
    }
    sendJson(res, dbError ? 500 : 200, { ok: !dbError, env, dbVersion, dbError });
    return;
  }

  if (req.method === "GET" && pathname === "/api/logs") {
    try {
      const sql = await ensureChatLogsTable();
      if (!sql) {
        sendJson(res, 503, { error: "未配置 DATABASE_URL" });
        return;
      }
      const rows = await sql`
        SELECT id, model, prompt, response, created_at
        FROM chat_logs
        ORDER BY id DESC
        LIMIT 20
      `;
      sendJson(res, 200, { logs: rows });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  if (req.method === "POST" && pathname === "/api/chat") {
    try {
      const raw = await readBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      const model =
        typeof body.model === "string" && body.model.trim() ? body.model.trim() : DEFAULT_MODEL;
      if (!prompt) {
        sendJson(res, 400, { error: "prompt 不能为空" });
        return;
      }
      const result = await askAi(prompt, model);
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 4. 信纸模板管理与 AI 制模 API
  if (req.method === "GET" && pathname === "/api/templates") {
    try {
      const settings = loadMaskedSettings();
      const templates = listTemplates();
      sendJson(res, 200, {
        templates,
        defaultTemplateId: settings.defaultTemplateId,
      });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  if (req.method === "POST" && pathname === "/api/templates/generate") {
    try {
      const raw = await readBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const description = typeof body.description === "string" ? body.description.trim() : "";
      if (!description) {
        sendJson(res, 400, { error: "请描述你想要生成的信纸模板风格（description 不能为空）" });
        return;
      }
      const locale = body.locale === "en" ? "en" : body.locale === "zh" ? "zh" : undefined;
      const baseStyle = typeof body.baseStyle === "string" ? body.baseStyle.trim() : undefined;
      const template = await generateTemplateWithAi(description, { locale, baseStyle });
      sendJson(res, 201, { template });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  const tplDelMatch = pathname.match(/^\/api\/templates\/([^/]+)$/);
  if (req.method === "DELETE" && tplDelMatch) {
    const id = decodeURIComponent(tplDelMatch[1]);
    try {
      const existing = listTemplates().find((t) => t.id === id);
      if (!existing) {
        sendJson(res, 404, { error: `未找到模板：${id}` });
        return;
      }
      if (existing.builtin) {
        sendJson(res, 400, { error: "内置精美模板不可删除" });
        return;
      }
      const removed = deleteCustomTemplate(id);
      if (!removed) {
        sendJson(res, 400, { error: "无法删除该模板" });
        return;
      }
      sendJson(res, 200, { deleted: true, id });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 5. 手动导入 API（含路径穿越/扩展名/体积严格校验）
  if (req.method === "GET" && pathname === "/api/imports") {
    try {
      sendJson(res, 200, {
        files: listImports(),
        guides: IMPORT_GUIDE_PROMPTS,
      });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  if (req.method === "POST" && pathname === "/api/imports") {
    try {
      // 允许最高 7MB JSON 请求体以容纳 5MB 文件正文与 JSON 转义
      const raw = await readBody(req, 7_000_000);
      const body = raw ? JSON.parse(raw) : {};
      const file = saveImportFile({
        filename: typeof body.filename === "string" ? body.filename : "",
        content: typeof body.content === "string" ? body.content : "",
        sourceLabel: typeof body.sourceLabel === "string" ? body.sourceLabel : undefined,
        project: typeof body.project === "string" ? body.project : undefined,
        date: typeof body.date === "string" ? body.date : undefined,
      });
      sendJson(res, 201, { file });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  const importDelMatch = pathname.match(/^\/api\/imports\/(.+)$/);
  if (req.method === "DELETE" && importDelMatch) {
    const filename = decodeURIComponent(importDelMatch[1]);
    try {
      const deleted = deleteImportFile(filename);
      if (!deleted) {
        sendJson(res, 404, { error: `未找到导入文件：${filename}` });
        return;
      }
      sendJson(res, 200, { deleted: true, filename });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 6. 设置与多 AI Provider 配置 API（严禁返回明文 apiKey）
  if (req.method === "GET" && pathname === "/api/settings") {
    try {
      sendJson(res, 200, loadMaskedSettings());
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  if (req.method === "PUT" && pathname === "/api/settings") {
    try {
      const raw = await readBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const updated = saveSettings(body);
      sendJson(res, 200, updated);
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 探测本机已安装/可零配置复用的官方 AI CLI
  if (req.method === "GET" && pathname === "/api/settings/local-clis") {
    try {
      const clis = await detectLocalClis();
      sendJson(res, 200, { clis });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  if (req.method === "POST" && pathname === "/api/settings/test") {
    try {
      const raw = await readBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const role = body.role as RoleKey;
      if (!VALID_ROLES.has(role)) {
        sendJson(res, 400, { error: "role 必须为 writer、mapper、template 或 image" });
        return;
      }
      const result = await testRoleConnection(role, body.config);
      sendJson(res, result.ok ? 200 : 502, result);
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 写作 AI 中转站连通性测试：按 OpenAI 兼容协议 GET {中转站地址}/v1/models 并返回模型 ID 列表
  if (req.method === "POST" && pathname === "/api/settings/models") {
    try {
      const raw = await readBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const role = VALID_ROLES.has(body.role as RoleKey) ? (body.role as RoleKey) : "writer";
      const saved = loadSettings()[role];
      const baseUrl =
        typeof body.baseUrl === "string" && body.baseUrl.trim() ? body.baseUrl.trim() : saved.baseUrl;
      if (!baseUrl) {
        sendJson(res, 400, { ok: false, error: "请填写中转站地址（Base URL）" });
        return;
      }
      let apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
      const norm = (u?: string) => (u || "").trim().replace(/\/+$/, "");
      if ((!apiKey || apiKey.includes("****")) && saved.apiKey && norm(saved.baseUrl) === norm(baseUrl)) {
        apiKey = saved.apiKey;
      }
      const result = await listOpenAiModels(baseUrl, apiKey);
      sendJson(res, 200, { ok: true, models: result.models, endpoint: result.endpoint });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const code = err instanceof RelayModelsError ? err.code : "unknown";
      const status = code === "missing_url" || code === "invalid_url" ? 400 : code === "timeout" ? 504 : 502;
      sendJson(res, status, { ok: false, code, error: message });
    }
    return;
  }

  // 无 API 零门槛协作：导出完整写信提示词+脱敏全年记忆包，供复制给豆包/WorkBuddy/ChatGPT 写信
  if (req.method === "POST" && pathname === "/api/review/export-prompt") {
    try {
      const raw = await readBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const corpus = readJsonFile<FullCorpus>(CORPUS_PATH);
      if (!corpus) {
        sendJson(res, 404, { error: "尚未生成全盘扫描语料，请先运行一次扫描" });
        return;
      }
      const dossier = readJsonFile<MemoryDossier>(DOSSIER_PATH);
      const language: "zh" | "en" = body.language === "en" ? "en" : "zh";
      const customPrompt =
        typeof body.customPrompt === "string" && body.customPrompt.trim()
          ? body.customPrompt.trim()
          : undefined;
      const prompt = buildStandalonePackPrompt(corpus, dossier, customPrompt, language);
      sendJson(res, 200, {
        prompt,
        charCount: prompt.length,
        totalProjects: corpus.totalProjects || 0,
        totalItems: corpus.totalItems || 0,
      });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 导入在豆包 / WorkBuddy 等外部工具写好的年度长信并直接套用信纸排版
  if (req.method === "POST" && pathname === "/api/letters/import-external") {
    try {
      const raw = await readBody(req, 2_000_000);
      const body = raw ? JSON.parse(raw) : {};
      const markdown = typeof body.markdown === "string" ? body.markdown.trim() : "";
      if (markdown.length < 20) {
        sendJson(res, 400, { error: "请粘贴至少 20 字的信件正文" });
        return;
      }
      const source =
        typeof body.source === "string" && body.source.trim() ? body.source.trim() : "外部助手";
      const settings = loadMaskedSettings();
      const templateId =
        typeof body.templateId === "string" && body.templateId.trim()
          ? body.templateId.trim()
          : settings.defaultTemplateId;
      const corpus = readJsonFile<FullCorpus>(CORPUS_PATH);
      const tpl = getTemplateById(templateId);

      fs.mkdirSync(path.dirname(LETTER_MD_PATH), { recursive: true });
      fs.writeFileSync(LETTER_MD_PATH, markdown, "utf-8");

      const generatedAt = new Date().toISOString();
      const html = renderTemplateLetterHtml({
        letterMarkdown: markdown,
        template: tpl,
        model: `external:${source}`,
        generatedAt,
        totalSources: corpus?.totalSourcesExtracted ?? 0,
        totalProjects: corpus?.totalProjects ?? 0,
        totalItems: corpus?.totalItems ?? 0,
        dateRange: corpus?.dateRange ?? { min: "2026-01-01", max: "2026-12-31" },
      });
      fs.writeFileSync(LETTER_HTML_PATH, html, "utf-8");

      let savedId: string | undefined;
      try {
        const sql = getSql();
        if (sql) {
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
              ${corpus?.year || 2026},
              ${`external:${source}`},
              ${corpus?.totalSourcesExtracted || 0},
              ${corpus?.totalProjects || 0},
              ${corpus?.totalItems || 0},
              ${markdown}
            )
            RETURNING id
          `) as Array<{ id: string | number }>;
          if (rows?.[0]?.id !== undefined) savedId = String(rows[0].id);
        }
      } catch {
        // 忽略数据库不可用
      }

      sendJson(res, 201, {
        ok: true,
        id: savedId,
        markdown,
        charCount: markdown.length,
        source,
        templateId: tpl.id,
      });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 7. 全盘语料概览与记忆档案 API
  if (req.method === "GET" && pathname === "/api/review/corpus") {
    const corpus = readJsonFile<FullCorpus>(CORPUS_PATH);
    if (!corpus) {
      sendJson(res, 200, { exists: false });
      return;
    }
    const projects = Array.isArray(corpus.projects)
      ? corpus.projects.map((p) => ({
          project: p.project,
          itemCount: p.itemCount,
          dateRange: p.dateRange,
          sampleItems: Array.isArray(p.items) ? p.items.slice(0, 6) : [],
        }))
      : [];
    const monthCounts = corpus.byMonth
      ? Object.entries(corpus.byMonth)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([month, items]) => ({ month, count: Array.isArray(items) ? items.length : 0 }))
      : [];

    sendJson(res, 200, {
      exists: true,
      generatedAt: corpus.generatedAt,
      year: corpus.year,
      dateRange: corpus.dateRange,
      totalSourcesExtracted: corpus.totalSourcesExtracted,
      totalProjects: corpus.totalProjects,
      totalItems: corpus.totalItems,
      sourcesScanned: corpus.sourcesScanned || [],
      projects,
      monthCounts,
    });
    return;
  }

  if (req.method === "GET" && pathname === "/api/review/dossier") {
    const dossier = readJsonFile<Record<string, unknown>>(DOSSIER_PATH);
    if (!dossier) {
      sendJson(res, 200, { exists: false });
      return;
    }
    sendJson(res, 200, { exists: true, ...dossier, dossier });
    return;
  }

  // 2026 年度灵魂画像与好奇心标本馆（基于现有全盘语料与记忆档案实时生成）
  if (req.method === "GET" && pathname === "/api/review/portrait") {
    try {
      const corpus = readJsonFile<FullCorpus>(CORPUS_PATH);
      const dossier = readJsonFile<MemoryDossier>(DOSSIER_PATH);
      if (!corpus) {
        sendJson(res, 200, { exists: false });
        return;
      }
      const portrait = buildSoulPortrait(corpus, dossier);
      sendJson(res, 200, { exists: true, portrait });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 2027 回信时间胶囊 CRUD API
  if (req.method === "GET" && pathname === "/api/capsules") {
    try {
      const capsules = await listCapsules();
      sendJson(res, 200, { capsules });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  if (req.method === "POST" && pathname === "/api/capsules") {
    try {
      const raw = await readBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const capsule = await createCapsule({
        title: typeof body.title === "string" ? body.title : undefined,
        content: typeof body.content === "string" ? body.content : "",
        moodTag: typeof body.moodTag === "string" ? body.moodTag : undefined,
        language: body.language === "en" ? "en" : body.language === "zh" ? "zh" : undefined,
        unlockDate: typeof body.unlockDate === "string" ? body.unlockDate : undefined,
        letterRef: typeof body.letterRef === "string" ? body.letterRef : undefined,
      });
      sendJson(res, 201, { capsule });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  const capsuleDelMatch = pathname.match(/^\/api\/capsules\/([^/]+)$/);
  if (req.method === "DELETE" && capsuleDelMatch) {
    const id = decodeURIComponent(capsuleDelMatch[1]);
    try {
      const deleted = await removeCapsule(id);
      if (!deleted) {
        sendJson(res, 404, { error: `未找到时间胶囊：${id}` });
        return;
      }
      sendJson(res, 200, { deleted: true, id });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 8. 读取最新信件、默认提示词与 Postgres 历史信件列表
  if (req.method === "GET" && pathname === "/api/letters") {
    const localLetter = readLocalLetterInfo();
    const settings = loadMaskedSettings();
    let history: Awaited<ReturnType<typeof listAnnualReports>> = [];
    let dbError: string | null = null;
    let latestMarkdown = localLetter.markdown;

    try {
      history = await listAnnualReports(30);
      if (!latestMarkdown && history.length > 0) {
        const latestDb = await getLatestAnnualReport();
        if (latestDb) latestMarkdown = latestDb.markdown_report;
      }
    } catch (err) {
      dbError = err instanceof Error ? err.message : String(err);
    }

    const zhLetter = readLangLetterInfo("zh");
    const enLetter = readLangLetterInfo("en");

    sendJson(res, 200, {
      localLetter,
      latestMarkdown,
      lettersByLang: {
        zh: zhLetter,
        en: enLetter,
      },
      defaultPrompt: getDefaultLetterPrompt(),
      defaultPromptZh: getDefaultLetterPrompt("zh"),
      defaultPromptEn: getDefaultLetterPrompt("en"),
      defaultModel: settings.writer.model || DEFAULT_MODEL,
      mapModel: settings.mapper.model || MAP_MODEL,
      fallbackModel: settings.fallbackModel || FALLBACK_MODEL,
      defaultTemplateId: settings.defaultTemplateId,
      defaultLanguage: settings.defaultLanguage,
      history,
      dbConnected: Boolean(getSql()) && !dbError,
      dbError,
    });
    return;
  }

  const letterIdMatch = pathname.match(/^\/api\/letters\/([^/]+)$/);
  if (req.method === "GET" && letterIdMatch) {
    const id = decodeURIComponent(letterIdMatch[1]);
    try {
      if (id === "latest") {
        const latest = await getLatestAnnualReport();
        if (!latest) {
          sendJson(res, 404, { error: "暂无历史信件记录" });
          return;
        }
        sendJson(res, 200, { letter: latest });
        return;
      }
      if (!getSql()) {
        sendJson(res, 503, { error: "未配置 DATABASE_URL" });
        return;
      }
      const record = await getAnnualReportById(id);
      if (!record) {
        sendJson(res, 404, { error: `未找到 ID 为 ${id} 的信件` });
        return;
      }
      sendJson(res, 200, { letter: record });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  // 9. 实时任务状态与触发全盘扫描+写信（透传模板、语言与数据源筛选）
  if (req.method === "GET" && pathname === "/api/review/status") {
    sendJson(res, 200, reviewStatus);
    return;
  }

  if (req.method === "POST" && pathname === "/api/review/run") {
    if (reviewStatus.running) {
      sendJson(res, 409, {
        accepted: false,
        error: "已有年度长信生成任务正在运行中，请稍候完成后再试。",
        status: reviewStatus,
      });
      return;
    }

    try {
      const raw = await readBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const model =
        typeof body.model === "string" && body.model.trim() ? body.model.trim() : undefined;
      const mapModel =
        typeof body.mapModel === "string" && body.mapModel.trim()
          ? body.mapModel.trim()
          : undefined;
      const fallbackModel =
        typeof body.fallbackModel === "string" && body.fallbackModel.trim()
          ? body.fallbackModel.trim()
          : undefined;
      const customPrompt =
        typeof body.customPrompt === "string" && body.customPrompt.trim()
          ? body.customPrompt.trim()
          : undefined;
      const skipExtract = Boolean(body.skipExtract);
      const templateId =
        typeof body.templateId === "string" && body.templateId.trim()
          ? body.templateId.trim()
          : undefined;
      const language: "zh" | "en" | undefined =
        body.language === "en" ? "en" : body.language === "zh" ? "zh" : undefined;
      const enableIllustrations =
        typeof body.enableIllustrations === "boolean" ? body.enableIllustrations : undefined;
      const selectedSources = parseStringArray(body.selectedSources);
      const excludeSources = parseStringArray(body.excludeSources);

      reviewStatus.running = true;
      reviewStatus.startedAt = new Date().toISOString();
      reviewStatus.finishedAt = null;
      reviewStatus.error = null;
      reviewStatus.logs = [];
      appendStatusLog(
        "starting",
        skipExtract
          ? `准备基于已有记忆档案重新写信（语言：${language || "默认"} / 模板：${templateId || "默认"}）...`
          : `准备执行全盘记忆扫描并写信（语言：${language || "默认"} / 模板：${templateId || "默认"}）...`
      );

      void runLetterPipeline({
        model,
        mapModel,
        fallbackModel,
        customPrompt,
        skipExtract,
        templateId,
        language,
        enableIllustrations,
        selectedSources,
        excludeSources,
        onProgress: (stage, detail) => appendStatusLog(stage, detail),
      })
        .then((result) => {
          reviewStatus.running = false;
          reviewStatus.finishedAt = new Date().toISOString();
          reviewStatus.error = null;
          reviewStatus.lastResultMeta = {
            id: result.id,
            model: result.model,
            mapModel: result.mapModel,
            templateId: result.templateId,
            templateName: result.templateName,
            language: result.language,
            generatedAt: result.generatedAt,
            totalSources: result.totalSources,
            totalProjects: result.totalProjects,
            totalItems: result.totalItems,
            dateRange: result.dateRange,
            mdPath: result.mdPath,
            htmlPath: result.htmlPath,
            savedToDb: result.savedToDb,
            charCount: result.letterMarkdown.length,
          };
          appendStatusLog(
            "done",
            `2026 年度长信已完成（共 ${result.letterMarkdown.length} 字，模型：${result.model}）`
          );
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          reviewStatus.running = false;
          reviewStatus.finishedAt = new Date().toISOString();
          reviewStatus.error = msg;
          appendStatusLog("error", `生成失败：${msg}`);
        });

      sendJson(res, 202, { accepted: true, status: reviewStatus });
    } catch (err) {
      sendJson(res, 400, {
        accepted: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  // 10. Skill / MCP 零门槛集成中心 API
  if (req.method === "GET" && pathname === "/api/integrations/overview") {
    try {
      sendJson(res, 200, getIntegrationsOverview());
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  if (req.method === "POST" && pathname === "/api/integrations/install-skill") {
    try {
      const raw = await readBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const targetIds = parseStringArray(body.targetIds);
      if (!targetIds || targetIds.length === 0) {
        sendJson(res, 400, { error: "请选择至少一个要安装 Skill 的客户端目标（targetIds）" });
        return;
      }
      const result = installSkillToTargets(targetIds);
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  if (req.method === "POST" && pathname === "/api/integrations/uninstall-skill") {
    try {
      const raw = await readBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const targetId = typeof body.targetId === "string" ? body.targetId.trim() : "";
      if (!targetId) {
        sendJson(res, 400, { error: "请提供要卸载的客户端标识（targetId）" });
        return;
      }
      const result = uninstallSkillFromTarget(targetId);
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  if (req.method === "GET" && pathname === "/api/integrations/skill.zip") {
    try {
      const zipBuf = buildSkillZipBuffer();
      res.writeHead(200, {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="year-in-ai-letter-skill.zip"',
        "Content-Length": String(zipBuf.length),
      });
      res.end(zipBuf);
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  if (req.method === "POST" && pathname === "/api/integrations/test-mcp") {
    try {
      const result = await testMcpServer();
      sendJson(res, result.ok ? 200 : 502, result);
    } catch (err) {
      sendJson(res, 500, {
        ok: false,
        latencyMs: 0,
        toolCount: 0,
        tools: [],
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  sendJson(res, 404, { error: "Not Found" });
});

export interface StartServerOptions {
  port?: number;
  host?: string;
  quiet?: boolean;
}

// 导出启动函数，供 src/cli.ts 复用；直接运行 node dist/server.js 时仍自动启动
export function startServer(
  options: StartServerOptions = {}
): Promise<{ server: http.Server; port: number; url: string }> {
  const port = options.port ?? PORT;
  const host = options.host;
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      server.removeListener("listening", onListening);
      reject(err);
    };
    const onListening = () => {
      server.removeListener("error", onError);
      const addr = server.address();
      const actualPort = addr && typeof addr === "object" ? addr.port : port;
      const url = `http://localhost:${actualPort}`;
      if (!options.quiet) {
        console.log(`2026 岁末来信 · 个人 AI 记忆小程序已启动: ${url}`);
      }
      resolve({ server, port: actualPort, url });
    };
    server.once("error", onError);
    server.once("listening", onListening);
    if (host) {
      server.listen(port, host);
    } else {
      server.listen(port);
    }
  });
}

const isDirectMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectMain) {
  void startServer({ port: PORT }).catch((err) => {
    console.error(`服务启动失败：${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
