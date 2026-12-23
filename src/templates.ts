// 信纸模板引擎：内置 7 套博物馆级模板管理、自定义模板持久化、AI 安全制模与实体叠纸 HTML 渲染

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateWithRole } from "./ai-providers.js";
import {
  BUILTIN_TEMPLATES,
  type LetterTemplate,
  type OrnamentStyle,
  type SealStyle,
  type TemplateLocale,
} from "./templates-presets.js";

export type { LetterTemplate, OrnamentStyle, SealStyle, TemplateLocale } from "./templates-presets.js";
export { BUILTIN_TEMPLATES } from "./templates-presets.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(currentDir, "..");
const CUSTOM_TEMPLATES_PATH = path.join(PROJECT_ROOT, "data", "templates.json");

const BUILTIN_IDS = new Set(BUILTIN_TEMPLATES.map((t) => t.id));
const VALID_ORNAMENTS = new Set<OrnamentStyle>([
  "guofeng",
  "gaozhi",
  "classic",
  "parchment",
  "kraft",
  "linen",
  "minimal",
]);
const DANGEROUS_CSS_RE =
  /<script|<\/style|javascript:|vbscript:|expression\(|@import|@charset|url\(|behavior:|-moz-binding/i;

// HTML 文本安全转义
function escapeHtml(text: string): string {
  return String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// 清洗危险 CSS 值：颜色
function sanitizeColor(value: unknown, fallback: string): string {
  const s = String(value ?? "").trim();
  if (!s || DANGEROUS_CSS_RE.test(s) || /[;{}<>]/.test(s)) return fallback;
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s)) return s;
  if (/^(rgba?|hsla?)\(\s*[\d.,%\s/]+\)$/i.test(s)) return s;
  if (/^[a-z]{3,24}$/i.test(s)) return s;
  return fallback;
}

// 清洗背景与渐变纹理（严格禁止 url() / @import / expression）
function sanitizeBackground(value: unknown, fallback: string): string {
  const s = String(value ?? "").trim();
  if (!s || s === "none") return s === "none" ? "none" : fallback;
  if (DANGEROUS_CSS_RE.test(s) || /[;{}<>\\]/.test(s)) return fallback;
  if (/^#([0-9a-f]{3,8})$/i.test(s) || /^(rgba?|hsla?)\(/i.test(s) || /^[a-z]+$/i.test(s)) {
    return s;
  }
  if (
    /(linear-gradient|radial-gradient|repeating-linear-gradient|repeating-radial-gradient)\(/i.test(s)
  ) {
    return s;
  }
  return fallback;
}

// 清洗背景尺寸（仅允许数值、百分比、auto 及逗号空格组合）
function sanitizeTextureSize(value: unknown, fallback: string): string {
  const s = String(value ?? "").trim();
  if (!s) return fallback;
  if (DANGEROUS_CSS_RE.test(s) || !/^[\d.a-z%,\s]+$/i.test(s)) return fallback;
  return s.slice(0, 120);
}

// 清洗立体阴影（禁止危险关键字及分号大括号逃逸）
function sanitizeBoxShadow(value: unknown, fallback: string): string {
  const s = String(value ?? "").trim();
  if (!s) return fallback;
  if (DANGEROUS_CSS_RE.test(s) || /[;{}<>\\]/.test(s)) return fallback;
  if (/^(inset\s+)?[\d.\spxrgba(),#a-z%-]+$/i.test(s)) return s.slice(0, 260);
  return fallback;
}

// 清洗边框样式
function sanitizeBorderStyle(value: unknown, fallback: string): string {
  const s = String(value ?? "").trim();
  if (!s || DANGEROUS_CSS_RE.test(s) || /[;{}<>\\]/.test(s)) return fallback;
  if (/^\d{1,2}px\s+(solid|dashed|dotted|double|groove|ridge)\s+[#a-z0-9(),.\s%]+$/i.test(s)) {
    return s;
  }
  return fallback;
}

// 清洗字体列表
function sanitizeFontFamily(value: unknown, fallback: string): string {
  const s = String(value ?? "").trim();
  if (!s || DANGEROUS_CSS_RE.test(s) || /[;{}<>\\]/.test(s)) return fallback;
  return s.slice(0, 180);
}

// 清洗字号与行高
function sanitizeMetric(value: unknown, re: RegExp, fallback: string): string {
  const s = String(value ?? "").trim();
  return re.test(s) ? s : fallback;
}

// 仅放行可信的 Google Fonts CSS2/CSS 地址（允许 CSS2 字重语法中的 @ 与 ;）
function sanitizeFontUrl(value: unknown, fallback: string): string {
  const s = String(value ?? "").trim();
  if (!s) return "";
  if (DANGEROUS_CSS_RE.test(s) || /[<>"'\s`]/.test(s)) return fallback;
  if (/^https:\/\/fonts\.googleapis\.com\/css2?\?[a-zA-Z0-9=&:+;,._%@-]+$/.test(s)) {
    return s;
  }
  return fallback;
}

// 清洗模板纯文本字段
function sanitizePlainText(value: unknown, maxLen: number, fallback = ""): string {
  const s = String(value ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/javascript:/gi, "")
    .trim();
  return (s || fallback).slice(0, maxLen);
}

// 清洗模板 ID，防止路径或 DOM 属性注入
function sanitizeTemplateId(value: unknown): string {
  const raw = String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  if (!raw || BUILTIN_IDS.has(raw)) {
    return `custom-${Date.now().toString(36)}`;
  }
  return raw;
}

// 严格清洗自定义附加 CSS（仅允许简单属性声明，阻断一切危险构造）
export function sanitizeCustomCss(value: unknown): string {
  const s = String(value ?? "").trim();
  if (!s || DANGEROUS_CSS_RE.test(s) || /[<>{}]/.test(s)) return "";
  return s
    .split(";")
    .map((decl) => decl.trim())
    .filter((decl) =>
      /^(letter-spacing|word-spacing|text-shadow|border-radius|box-shadow)\s*:\s*[^;{}<>\\]+$/i.test(
        decl
      )
    )
    .join("; ");
}

// 推断旧模板的装饰风格
function inferOrnament(id: string | undefined, locale: TemplateLocale): OrnamentStyle {
  if (id === "cn-guofeng") return "guofeng";
  if (id === "cn-gaozhi") return "gaozhi";
  if (id === "cn-classic") return "classic";
  if (id === "en-parchment") return "parchment";
  if (id === "en-kraft") return "kraft";
  if (id === "en-linen") return "linen";
  return locale === "en" ? "linen" : "minimal";
}

// 对任意来源的模板对象进行全方位安全清洗
export function sanitizeTemplate(
  raw: Partial<LetterTemplate>,
  localeHint?: TemplateLocale
): LetterTemplate {
  const locale: TemplateLocale =
    raw.locale === "en" || raw.locale === "zh" ? raw.locale : localeHint || "zh";
  const base =
    BUILTIN_TEMPLATES.find((t) => t.id === (locale === "en" ? "en-parchment" : "cn-guofeng")) ||
    BUILTIN_TEMPLATES[0];

  const sealStyle: SealStyle =
    raw.sealStyle === "chinese" || raw.sealStyle === "wax" || raw.sealStyle === "none"
      ? raw.sealStyle
      : locale === "en"
        ? "wax"
        : "chinese";

  const ornamentStyle: OrnamentStyle =
    typeof raw.ornamentStyle === "string" && VALID_ORNAMENTS.has(raw.ornamentStyle as OrnamentStyle)
      ? (raw.ornamentStyle as OrnamentStyle)
      : inferOrnament(raw.id, locale);

  return {
    id: sanitizeTemplateId(raw.id),
    name: sanitizePlainText(raw.name, 28, locale === "en" ? "Custom Letter" : "定制信纸"),
    locale,
    category: sanitizePlainText(raw.category, 32, locale === "en" ? "AI Custom" : "AI 定制"),
    description: sanitizePlainText(raw.description, 120, "由 AI 定制生成的专属信纸模板。"),
    builtin: false,
    pageBg: sanitizeBackground(raw.pageBg, base.pageBg),
    paperBg: sanitizeColor(raw.paperBg, base.paperBg),
    paperTexture: sanitizeBackground(raw.paperTexture, base.paperTexture),
    inkColor: sanitizeColor(raw.inkColor, base.inkColor),
    accentColor: sanitizeColor(raw.accentColor, base.accentColor),
    borderColor: sanitizeColor(raw.borderColor, base.borderColor),
    borderStyle: sanitizeBorderStyle(raw.borderStyle, base.borderStyle),
    fontFamily: sanitizeFontFamily(raw.fontFamily, base.fontFamily),
    headingFont: sanitizeFontFamily(raw.headingFont, base.headingFont),
    fontSize: sanitizeMetric(raw.fontSize, /^(1[3-9]|2[0-6])(\.\d+)?px$/, base.fontSize),
    lineHeight: sanitizeMetric(raw.lineHeight, /^(1\.[5-9]|2(\.[0-5])?)$/, base.lineHeight),
    fontUrl: sanitizeFontUrl(raw.fontUrl, base.fontUrl),
    sealText: sanitizePlainText(raw.sealText, 8, locale === "en" ? "2026" : "岁末"),
    sealStyle,
    previewSample: sanitizePlainText(
      raw.previewSample,
      16,
      locale === "en" ? "Dear 2026" : "见字如面"
    ),
    textureSize: sanitizeTextureSize(raw.textureSize, "auto"),
    ornamentStyle,
    paperShadow: sanitizeBoxShadow(
      raw.paperShadow,
      base.paperShadow || "0 26px 64px rgba(32, 24, 18, 0.18)"
    ),
    customCss: sanitizeCustomCss(raw.customCss),
    createdAt: raw.createdAt || new Date().toISOString(),
  };
}

// 读取本地自定义模板列表
function loadCustomTemplates(): LetterTemplate[] {
  if (!fs.existsSync(CUSTOM_TEMPLATES_PATH)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(CUSTOM_TEMPLATES_PATH, "utf-8"));
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => sanitizeTemplate(item as Partial<LetterTemplate>));
  } catch {
    return [];
  }
}

// 写入自定义模板文件
function persistCustomTemplates(list: LetterTemplate[]): void {
  fs.mkdirSync(path.dirname(CUSTOM_TEMPLATES_PATH), { recursive: true });
  fs.writeFileSync(CUSTOM_TEMPLATES_PATH, JSON.stringify(list, null, 2), "utf-8");
}

// 列出全部模板（内置 7 套 + 自定义模板）
export function listTemplates(): LetterTemplate[] {
  return [...BUILTIN_TEMPLATES, ...loadCustomTemplates()];
}

// 根据 ID 获取模板（未命中时回退至默认国风宣纸笺）
export function getTemplateById(id?: string): LetterTemplate {
  const target = (id || "").trim();
  const all = listTemplates();
  return all.find((t) => t.id === target) || BUILTIN_TEMPLATES[0];
}

// 保存自定义模板（自动清洗安全字段）
export function saveCustomTemplate(tpl: Partial<LetterTemplate>): LetterTemplate {
  const clean = sanitizeTemplate(tpl);
  const existing = loadCustomTemplates();
  const filtered = existing.filter((item) => item.id !== clean.id);
  filtered.push(clean);
  persistCustomTemplates(filtered);
  return clean;
}

// 删除自定义模板（内置模板不可删除）
export function deleteCustomTemplate(id: string): boolean {
  const target = (id || "").trim();
  if (!target || BUILTIN_IDS.has(target)) return false;
  const existing = loadCustomTemplates();
  const next = existing.filter((item) => item.id !== target);
  if (next.length === existing.length) return false;
  persistCustomTemplates(next);
  return true;
}

// 解析模型返回的模板 JSON
function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

// 调用“制作模板 AI”按自然语言风格描述生成并持久化新模板
export async function generateTemplateWithAi(
  description: string,
  options?: { locale?: TemplateLocale; baseStyle?: string }
): Promise<LetterTemplate> {
  const desc = description.trim();
  if (!desc) {
    throw new Error("请先描述你想要的信纸模板风格");
  }

  const locale: TemplateLocale =
    options?.locale || (/[a-zA-Z]{4,}/.test(desc) && !/[\u4e00-\u9fa5]/.test(desc) ? "en" : "zh");
  const baseHint = options?.baseStyle ? `参考基底风格：${options.baseStyle}` : "";

  const prompt = `你是一位顶尖纸品与书信排版设计师。请根据用户描述设计一张极具实体触感、杂志级审美的信纸模板，并仅输出一个合法 JSON 对象（不要任何多余解释）。

用户风格描述：${desc}
语言倾向：${locale === "en" ? "英文（可使用 Dancing Script / Caveat / Sacramento / Cormorant Garamond）" : "中文（可使用 Ma Shan Zheng / Zhi Mang Xing / Long Cang / Noto Serif SC）"}
${baseHint}

安全与格式约束：
1. 禁止输出任何 <script>、<iframe>、javascript:、expression()、@import 或 url(...)。
2. paperTexture 与 pageBg 只能使用纯色或 CSS linear-gradient / radial-gradient / repeating-linear-gradient。
3. fontUrl 若填写，必须是合法的 https://fonts.googleapis.com/css2?family=... 地址。
4. 确保文字 inkColor 与纸底 paperBg 具备高对比度，适合长信深读；如果使用深色纸底（如暗夜、敦煌暗金、深赭石），inkColor 必须使用高对比浅色（如 #f4ebd8 / #e8dcc8），borderColor 和 accentColor 也必须是明亮可见的金色/浅朱砂/暖白色，严禁深底配深字！

JSON 字段：
{
  "id": "简短英文slug，如 dunhuang-gold",
  "name": "模板中文名（8字以内）",
  "locale": "${locale}",
  "category": "简短风格标签",
  "description": "一句 40 字以内的审美描述",
  "previewSample": "${locale === "en" ? "2-3 word greeting" : "4字中文样本，如 见字如面"}",
  "ornamentStyle": "${locale === "en" ? "parchment | kraft | linen | minimal" : "guofeng | gaozhi | classic | minimal"}",
  "pageBg": "外部桌案背景渐变",
  "paperBg": "信纸底色 #hex",
  "paperTexture": "CSS 渐变肌理或 none",
  "textureSize": "对应 background-size，如 18px 18px 或 auto",
  "inkColor": "墨水文字色 #hex",
  "accentColor": "印章与引用强调色 #hex",
  "borderColor": "边框色 #hex",
  "borderStyle": "如 3px double #b84b3e 或 1px solid #d0c0a0",
  "fontFamily": "正文字体栈",
  "headingFont": "标题字体栈",
  "fontSize": "如 18px 或 20px",
  "lineHeight": "如 2.0",
  "fontUrl": "https://fonts.googleapis.com/css2?family=...",
  "sealText": "2-4字印章或短标记",
  "sealStyle": "${locale === "en" ? "wax" : "chinese"}"
}`;

  const res = await generateWithRole("template", prompt, {
    timeoutMs: 55_000,
    temperature: 0.7,
  });

  const parsed = extractJsonObject(res.text);
  if (!parsed) {
    throw new Error("模板 AI 未返回合法 JSON 配置，请重试或换一种描述");
  }

  return saveCustomTemplate({
    ...(parsed as Partial<LetterTemplate>),
    locale: parsed.locale === "en" || parsed.locale === "zh" ? parsed.locale : locale,
  });
}

// 行内 Markdown 渲染（先转义防 XSS）
function renderInlineMarkdown(line: string): string {
  let html = escapeHtml(line);
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, "<em>$1</em>");
  return html;
}

// 仅允许本地安全生成的 /reports/images/<filename> 图片（导出 HTML 时内联为 base64 防离线丢图）
function resolveSafeImageSrc(rawUrl: string, inlineBase64: boolean): string | null {
  const cleaned = rawUrl.trim();
  const m = cleaned.match(/^\/reports\/images\/([a-zA-Z0-9._-]+\.(?:png|jpe?g|webp))$/i);
  if (!m) return null;
  const filename = m[1];
  if (!inlineBase64) return `/reports/images/${filename}`;
  const fullPath = path.join(PROJECT_ROOT, "reports", "images", filename);
  if (!fs.existsSync(fullPath)) return `/reports/images/${filename}`;
  try {
    const buf = fs.readFileSync(fullPath);
    const ext = path.extname(filename).toLowerCase();
    const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return `/reports/images/${filename}`;
  }
}

// 将一段文本切分为真实稿纸方格 token（中文/标点占 1 格，2~3 个 ASCII 字母数字合并占 1 格）
function splitIntoGridTokens(text: string): string[] {
  const tokens: string[] = [];
  let asciiBuf = "";
  const flushAscii = () => {
    if (!asciiBuf) return;
    // 将连续 ASCII 字符按每 2~3 字符拆格，短数字如 2026 拆成 20/26 或保持紧凑
    if (asciiBuf.length <= 4 && /^\d+$/.test(asciiBuf)) {
      tokens.push(asciiBuf);
    } else if (asciiBuf.length <= 3) {
      tokens.push(asciiBuf);
    } else {
      for (let i = 0; i < asciiBuf.length; i += 2) {
        tokens.push(asciiBuf.slice(i, i + 2));
      }
    }
    asciiBuf = "";
  };

  for (const ch of text) {
    if (ch === "\n") {
      flushAscii();
      continue;
    }
    if (/[ -~]/.test(ch)) {
      if (ch === " ") {
        flushAscii();
        continue;
      }
      asciiBuf += ch;
      if (asciiBuf.length >= 6) flushAscii();
    } else {
      flushAscii();
      tokens.push(ch);
    }
  }
  flushAscii();
  return tokens;
}

// 将含行内 **strong** / `code` / *em* 的段落渲染为真实“一字一格”方格稿纸
function renderGaozhiParagraph(lines: string[], indentTwo: boolean, isSignoff: boolean): string {
  const joined = lines.join(" ").trim();
  const segments: Array<{ text: string; strong: boolean; em: boolean; code: boolean }> = [];
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|(?<!\*)\*[^*]+\*(?!\*))/g;
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(joined)) !== null) {
    if (m.index > lastIdx) {
      segments.push({ text: joined.slice(lastIdx, m.index), strong: false, em: false, code: false });
    }
    const raw = m[0];
    if (raw.startsWith("**")) {
      segments.push({ text: raw.slice(2, -2), strong: true, em: false, code: false });
    } else if (raw.startsWith("`")) {
      segments.push({ text: raw.slice(1, -1), strong: false, em: false, code: true });
    } else {
      segments.push({ text: raw.slice(1, -1), strong: false, em: true, code: false });
    }
    lastIdx = tokenRe.lastIndex;
  }
  if (lastIdx < joined.length) {
    segments.push({ text: joined.slice(lastIdx), strong: false, em: false, code: false });
  }

  const cells: string[] = [];
  if (indentTwo) {
    cells.push('<span class="gz-cell gz-indent" aria-hidden="true"></span>');
    cells.push('<span class="gz-cell gz-indent" aria-hidden="true"></span>');
  }
  for (const seg of segments) {
    const cls = ["gz-cell"];
    if (seg.strong) cls.push("gz-strong");
    if (seg.em) cls.push("gz-em");
    if (seg.code) cls.push("gz-code");
    for (const tk of splitIntoGridTokens(seg.text)) {
      const isAscii = /^[!-~]+$/.test(tk);
      const asciiCls = isAscii && tk.length > 1 ? " gz-ascii" : "";
      cells.push(`<span class="${cls.join(" ")}${asciiCls}">${escapeHtml(tk)}</span>`);
    }
  }
  return `<div class="gz-para${isSignoff ? " gz-signoff" : ""}">${cells.join("")}</div>`;
}

// 轻量安全 Markdown 转 HTML（支持 #### 标题、重点强调、引用、安全插图、中文首行空两格、真稿纸方格）
function markdownToHtml(
  markdown: string,
  dividerGlyph: string,
  options?: { ornament?: OrnamentStyle; isZhContent?: boolean; inlineImages?: boolean }
): string {
  const ornament = options?.ornament || "minimal";
  const isZh = Boolean(options?.isZhContent);
  const inlineImages = Boolean(options?.inlineImages);
  const isGaozhi = ornament === "gaozhi";

  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  interface RawBlock {
    type: "para" | "quote" | "ul" | "ol" | "heading" | "hr" | "img";
    lines?: string[];
    level?: number;
    text?: string;
    caption?: string;
    src?: string;
  }
  const rawBlocks: RawBlock[] = [];
  let para: string[] = [];
  let quote: string[] = [];
  let ul: string[] = [];
  let ol: string[] = [];

  const flushPara = () => {
    if (para.length) {
      rawBlocks.push({ type: "para", lines: para });
      para = [];
    }
  };
  const flushQuote = () => {
    if (quote.length) {
      rawBlocks.push({ type: "quote", lines: quote });
      quote = [];
    }
  };
  const flushLists = () => {
    if (ul.length) {
      rawBlocks.push({ type: "ul", lines: ul });
      ul = [];
    }
    if (ol.length) {
      rawBlocks.push({ type: "ol", lines: ol });
      ol = [];
    }
  };
  const flushAll = () => {
    flushPara();
    flushQuote();
    flushLists();
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushAll();
      continue;
    }
    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      flushAll();
      rawBlocks.push({ type: "hr" });
      continue;
    }
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      flushAll();
      const safeSrc = resolveSafeImageSrc(imgMatch[2], inlineImages);
      if (safeSrc) {
        rawBlocks.push({ type: "img", caption: imgMatch[1].trim(), src: safeSrc });
      }
      continue;
    }
    const h = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (h) {
      flushAll();
      rawBlocks.push({ type: "heading", level: Math.min(4, h[1].length), text: h[2].trim() });
      continue;
    }
    const q = trimmed.match(/^>\s?(.*)$/);
    if (q) {
      flushPara();
      flushLists();
      quote.push(q[1]);
      continue;
    }
    const u = trimmed.match(/^[-*•]\s+(.+)$/);
    if (u) {
      flushPara();
      flushQuote();
      if (ol.length) flushLists();
      ul.push(u[1]);
      continue;
    }
    const o = trimmed.match(/^\d+\.\s+(.+)$/);
    if (o) {
      flushPara();
      flushQuote();
      if (ul.length) flushLists();
      ol.push(o[1]);
      continue;
    }
    flushQuote();
    flushLists();
    para.push(trimmed);
  }
  flushAll();

  const totalBlocks = rawBlocks.length;
  const htmlParts: string[] = [];

  for (let i = 0; i < totalBlocks; i += 1) {
    const b = rawBlocks[i];
    if (b.type === "hr") {
      htmlParts.push(`<div class="divider" role="separator"><span>${escapeHtml(dividerGlyph)}</span></div>`);
      continue;
    }
    if (b.type === "img" && b.src) {
      htmlParts.push(
        `<figure class="letter-figure"><img src="${escapeHtml(b.src)}" alt="${escapeHtml(b.caption || "岁末插画")}" loading="lazy" />${b.caption ? `<figcaption>${escapeHtml(b.caption)}</figcaption>` : ""}</figure>`
      );
      continue;
    }
    if (b.type === "heading") {
      const lv = b.level || 2;
      htmlParts.push(`<h${lv}>${renderInlineMarkdown(b.text || "")}</h${lv}>`);
      continue;
    }
    if (b.type === "quote") {
      htmlParts.push(`<blockquote><p class="no-indent">${(b.lines || []).map(renderInlineMarkdown).join("<br />")}</p></blockquote>`);
      continue;
    }
    if (b.type === "ul") {
      htmlParts.push(`<ul>${(b.lines || []).map((x) => `<li>${renderInlineMarkdown(x)}</li>`).join("")}</ul>`);
      continue;
    }
    if (b.type === "ol") {
      htmlParts.push(`<ol>${(b.lines || []).map((x) => `<li>${renderInlineMarkdown(x)}</li>`).join("")}</ol>`);
      continue;
    }
    const pLines = b.lines || [];
    const plain = pLines.join(" ").replace(/[*`]/g, "").trim();
    const isOpeningSalutation =
      isZh && i === 0 && plain.length <= 18 && /[：:。！!，,]$/.test(plain);
    const isClosingSignoff =
      isZh && i >= totalBlocks - 2 && totalBlocks >= 4 && plain.length <= 30 && !/[。！？]$/.test(plain);

    if (isGaozhi && isZh) {
      htmlParts.push(renderGaozhiParagraph(pLines, !isOpeningSalutation && !isClosingSignoff, isClosingSignoff));
    } else {
      const cls = isOpeningSalutation ? "no-indent salutation" : isClosingSignoff ? "no-indent signoff" : "";
      htmlParts.push(`<p${cls ? ` class="${cls}"` : ""}>${pLines.map(renderInlineMarkdown).join("<br />")}</p>`);
    }
  }

  return htmlParts.join("\n");
}

// 渲染博物馆级独立信纸 HTML（多层叠纸投影 + 桌案氛围光影 + 纸面纹理 + 中式角花/欧美蜡印 + 顶部打印栏）
export function renderTemplateLetterHtml(params: {
  letterMarkdown: string;
  template?: LetterTemplate;
  templateId?: string;
  model: string;
  generatedAt: string;
  totalSources: number;
  totalProjects: number;
  totalItems: number;
  dateRange: { min: string; max: string };
  dossierSummary?: unknown;
}): string {
  const tpl = params.template
    ? params.template.builtin
      ? params.template
      : sanitizeTemplate(params.template)
    : getTemplateById(params.templateId);

  const isEn = tpl.locale === "en";
  const ornament: OrnamentStyle = tpl.ornamentStyle || inferOrnament(tpl.id, tpl.locale);
  const safeFontUrl = sanitizeFontUrl(tpl.fontUrl, "");
  const fontLink = safeFontUrl ? `<link rel="stylesheet" href="${escapeHtml(safeFontUrl)}" />` : "";
  const extraStyle = sanitizeCustomCss(tpl.customCss);
  const safePaperBg = sanitizeColor(tpl.paperBg, "#fffdf8");
  const safeInk = sanitizeColor(tpl.inkColor, "#2b2520");
  const safeAccent = sanitizeColor(tpl.accentColor, "#a63228");
  const safeBorder = sanitizeColor(tpl.borderColor, "#d4c8b6");
  const safeBorderStyle = sanitizeBorderStyle(tpl.borderStyle, "1px solid #dfd5c5");
  const safePageBg = sanitizeBackground(tpl.pageBg, "#f3ede3");
  const safeTexture = sanitizeBackground(tpl.paperTexture, "none");
  const safeTexSize = sanitizeTextureSize(tpl.textureSize, "auto");
  const safeShadow = sanitizeBoxShadow(
    tpl.paperShadow,
    "0 28px 68px rgba(32, 24, 18, 0.2), 0 6px 18px rgba(32, 24, 18, 0.1)"
  );
  const safeBodyFont = sanitizeFontFamily(tpl.fontFamily, "Georgia, serif");
  const safeHeadFont = sanitizeFontFamily(tpl.headingFont, safeBodyFont);
  const safeFontSize = sanitizeMetric(tpl.fontSize, /^(1[3-9]|2[0-6])(\.\d+)?px$/, "18px");
  const safeLineHeight = sanitizeMetric(tpl.lineHeight, /^(1\.[5-9]|2(\.[0-5])?)$/, "2.0");

  const dividerGlyph = isEn ? "✦ ❦ ✦" : "· ◈ ·";
  // 按正文实际语种统计字数/词数，避免中文长信套用英文模板时误显示为 words
  const cjkCount = (params.letterMarkdown.match(/[\u4e00-\u9fff]/g) || []).length;
  const isZhContent = cjkCount >= 30;
  const renderedBody = markdownToHtml(params.letterMarkdown, dividerGlyph, {
    ornament,
    isZhContent,
    inlineImages: true,
  });
  const dateSpan =
    params.dateRange?.min && params.dateRange?.max
      ? `${params.dateRange.min} — ${params.dateRange.max}`
      : "2026";
  const generatedDate = params.generatedAt ? params.generatedAt.slice(0, 10) : "2026";
  const countLabel = isZhContent
    ? `约 ${params.letterMarkdown.replace(/\s+/g, "").length} 字`
    : `${params.letterMarkdown.trim().split(/\s+/).filter(Boolean).length} words`;

  // 竖排朱砂方印 / 3D 浮雕火漆蜡印
  const sealHtml =
    tpl.sealStyle === "none" || !tpl.sealText
      ? ""
      : tpl.sealStyle === "wax"
        ? `<div class="wax-seal" aria-label="${escapeHtml(tpl.sealText)}"><span>${escapeHtml(tpl.sealText)}</span></div>`
        : `<div class="cn-seal" aria-label="${escapeHtml(tpl.sealText)}">${escapeHtml(tpl.sealText)}</div>`;

  // 中式四角角花或羊皮纸古典内框角饰
  const cornersHtml =
    ornament === "guofeng" || ornament === "parchment"
      ? `<span class="corner tl" aria-hidden="true"></span><span class="corner tr" aria-hidden="true"></span><span class="corner bl" aria-hidden="true"></span><span class="corner br" aria-hidden="true"></span>`
      : "";

  // 稿纸页眉双格线装饰
  const headerSubtitle =
    ornament === "gaozhi"
      ? "二〇二六年度手稿 · 见字如面"
      : ornament === "guofeng"
        ? "岁末谨启 · 展信安好"
        : isEn
          ? "A YEAR-END LETTER · 2026"
          : "岁末来信 · 2026";

  // 针对横线信纸，横线独立绑定至每个文本块避免插图/标题造成基线累计漂移
  const bodyAlignCss =
    ornament === "gaozhi"
      ? `font-size: 18px; line-height: 1.4; letter-spacing: 0;`
      : ornament === "classic"
        ? `--rule-step: 38px; font-size: 17px; line-height: var(--rule-step); letter-spacing: 0.02em;`
        : `font-size: ${safeFontSize}; line-height: ${safeLineHeight}; letter-spacing: 0.025em;`;

  const pMarginCss =
    ornament === "classic"
      ? `margin: 0 0 18px 0; padding: 0; line-height: var(--rule-step);`
      : "margin: 0 0 1.25em;";

  return `<!doctype html>
<html lang="${isEn ? "en" : "zh-CN"}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(isEn ? "A Letter to You · 2026" : "写给你的 2026 年度长信")} · ${escapeHtml(tpl.name)}</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%23a63228'/%3E%3Crect x='4' y='4' width='24' height='24' rx='3' fill='none' stroke='%23fff6e8' stroke-width='1.5' stroke-opacity='.75'/%3E%3Ctext x='16' y='21.5' text-anchor='middle' font-size='14' fill='%23fff6e8' font-family='serif'%3E%E4%BF%A1%3C/text%3E%3C/svg%3E" />
  ${fontLink}
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      padding: 28px 20px 88px;
      background: ${safePageBg};
      color: ${safeInk};
      font-family: ${safeBodyFont};
      -webkit-font-smoothing: antialiased;
    }
    /* 顶部优雅工具条（打印时自动隐藏） */
    .topbar {
      max-width: 820px;
      margin: 0 auto 24px;
      padding: 10px 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      background: rgba(255, 252, 246, 0.72);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid rgba(255, 255, 255, 0.55);
      border-radius: 999px;
      box-shadow: 0 8px 24px rgba(32, 24, 16, 0.1);
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
      font-size: 12.5px;
      color: #3d332a;
    }
    .topbar-meta { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .topbar-tag {
      padding: 3px 10px;
      border-radius: 999px;
      background: rgba(166, 50, 40, 0.08);
      color: ${safeAccent};
      font-weight: 600;
    }
    .topbar-actions { display: flex; align-items: center; gap: 8px; }
    .top-btn {
      appearance: none;
      border: 1px solid rgba(72, 58, 44, 0.2);
      background: rgba(255, 255, 255, 0.86);
      color: #2c241d;
      padding: 6px 14px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      text-decoration: none;
      transition: transform 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
    }
    .top-btn:hover { transform: translateY(-1px); background: #fff; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08); }
    .top-btn.primary { background: ${safeAccent}; border-color: ${safeAccent}; color: #fffaf2; }
    /* 多层叠纸容器 */
    .desk-stage {
      position: relative;
      max-width: 816px;
      margin: 14px auto 0;
      padding: 12px;
    }
    .paper-stack {
      position: relative;
    }
    .paper-stack::before,
    .paper-stack::after {
      content: "";
      position: absolute;
      inset: 0;
      border-radius: 5px;
      background-color: ${safePaperBg};
      border: 1px solid ${safeBorder};
      pointer-events: none;
    }
    .paper-stack::before {
      transform: rotate(-1.35deg) translate(-7px, 8px);
      opacity: 0.72;
      filter: brightness(0.95);
      box-shadow: 0 18px 42px rgba(32, 22, 12, 0.14);
      z-index: 0;
    }
    .paper-stack::after {
      transform: rotate(0.95deg) translate(6px, 5px);
      opacity: 0.84;
      filter: brightness(0.98);
      box-shadow: 0 14px 32px rgba(32, 22, 12, 0.12);
      z-index: 1;
    }
    /* 主信纸 */
    .paper {
      position: relative;
      z-index: 2;
      background-color: ${safePaperBg};
      background-image: ${safeTexture};
      background-size: ${safeTexSize};
      padding: ${ornament === "classic" ? "64px 58px 56px 76px" : "68px 62px 58px"};
      border-radius: 4px;
      border: ${safeBorderStyle};
      box-shadow: ${safeShadow};
      overflow: hidden;
      ${extraStyle}
    }
    /* 精致内框线（国风 / 羊皮纸 / 亚麻） */
    .paper-inner-frame {
      position: relative;
      ${ornament === "guofeng" || ornament === "parchment" ? `padding: 28px 30px; border: 1px solid ${safeBorder};` : ornament === "linen" ? `padding: 20px 24px; border-top: 1px solid ${safeBorder}; border-bottom: 1px solid ${safeBorder};` : ""}
    }
    /* 四角角花（纯 CSS 几何回纹 / 古典折角） */
    .corner {
      position: absolute;
      width: 24px;
      height: 24px;
      border-color: ${safeAccent};
      opacity: 0.78;
      pointer-events: none;
    }
    .corner.tl { top: 14px; left: 14px; border-top: 2px solid; border-left: 2px solid; }
    .corner.tr { top: 14px; right: 14px; border-top: 2px solid; border-right: 2px solid; }
    .corner.bl { bottom: 14px; left: 14px; border-bottom: 2px solid; border-left: 2px solid; }
    .corner.br { bottom: 14px; right: 14px; border-bottom: 2px solid; border-right: 2px solid; }
    .orn-parchment .corner { width: 18px; height: 18px; border-radius: 2px; opacity: 0.6; }
    /* 页眉信笺栏 */
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      padding-bottom: 18px;
      margin-bottom: ${ornament === "gaozhi" ? "38px" : ornament === "classic" ? "36px" : "34px"};
      border-bottom: ${ornament === "gaozhi" ? `2px solid ${safeBorder}` : `1px dashed ${safeBorder}`};
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
    }
    .header-left { display: flex; flex-direction: column; gap: 4px; }
    .header-kicker {
      font-size: 11.5px;
      letter-spacing: 0.16em;
      color: ${safeAccent};
      font-weight: 600;
    }
    .header-date { font-size: 12px; letter-spacing: 0.08em; opacity: 0.68; }
    /* 竖排朱砂阳文方印 */
    .cn-seal {
      writing-mode: vertical-rl;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 7px 6px;
      background: ${safeAccent};
      color: #fff6e8;
      border: 1.5px solid rgba(255, 240, 220, 0.45);
      outline: 2px solid ${safeAccent};
      outline-offset: 2px;
      font-family: "Zhi Mang Xing", "Ma Shan Zheng", "Kaiti SC", serif;
      font-size: 13.5px;
      line-height: 1.15;
      letter-spacing: 0.18em;
      border-radius: 2px;
      transform: rotate(-4deg);
      box-shadow: 0 3px 10px rgba(120, 28, 22, 0.25);
      user-select: none;
    }
    /* 3D 浮雕火漆蜡印 */
    .wax-seal {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 56px;
      height: 56px;
      border-radius: 48% 52% 50% 50% / 52% 48% 52% 48%;
      background:
        radial-gradient(circle at 32% 28%, rgba(255, 255, 255, 0.34), transparent 40%),
        radial-gradient(circle at 70% 76%, rgba(0, 0, 0, 0.32), transparent 48%),
        ${safeAccent};
      color: rgba(255, 245, 225, 0.94);
      font-family: Georgia, "Times New Roman", serif;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.08em;
      box-shadow:
        inset 0 2px 5px rgba(255, 255, 255, 0.32),
        inset 0 -4px 8px rgba(0, 0, 0, 0.36),
        0 6px 14px rgba(28, 12, 6, 0.34);
      transform: rotate(-6deg);
      user-select: none;
    }
    .wax-seal span {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      border: 1px solid rgba(255, 240, 214, 0.4);
      text-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
    }
    /* 正文排印与重点高亮 */
    .letter-body { ${bodyAlignCss} }
    .letter-body h1, .letter-body h2, .letter-body h3, .letter-body h4 {
      font-family: ${safeHeadFont};
      color: ${safeInk};
      line-height: ${ornament === "classic" ? "var(--rule-step)" : "1.45"};
      margin: ${ornament === "classic" ? "var(--rule-step) 0 0 0" : "1.7em 0 0.65em"};
    }
    .letter-body h1 { font-size: ${ornament === "classic" ? "1.35em" : "1.65em"}; margin-top: 0; letter-spacing: 0.04em; }
    .letter-body h2 {
      font-size: ${ornament === "classic" ? "1.2em" : "1.32em"};
      padding-bottom: ${ornament === "classic" ? "0" : "6px"};
      border-bottom: ${ornament === "classic" ? "none" : `1px dashed ${safeBorder}`};
    }
    .letter-body h3 { font-size: 1.12em; color: ${safeAccent}; }
    .letter-body h4 { font-size: 1.04em; color: ${safeInk}; }
    .letter-body p { ${pMarginCss} text-align: justify; ${isZhContent && ornament !== "gaozhi" ? "text-indent: 2em;" : ""} }
    ${ornament === "classic" ? `.letter-body p, .letter-body li, .letter-body h1, .letter-body h2, .letter-body h3, .letter-body h4 {
      background-image: repeating-linear-gradient(to bottom, transparent 0, transparent calc(var(--rule-step) - 1px), rgba(108, 126, 142, 0.28) calc(var(--rule-step) - 1px), rgba(108, 126, 142, 0.28) var(--rule-step));
      background-size: 100% var(--rule-step);
      background-position: 0 0;
      background-origin: content-box;
      background-repeat: repeat-y;
    }` : ""}
    .letter-body p.no-indent { text-indent: 0 !important; }
    .letter-body p.salutation { font-weight: 600; }
    .letter-body p.signoff { text-align: right; margin-bottom: ${ornament === "classic" ? "0" : "0.45em"}; }
    .letter-body strong {
      font-weight: 700;
      padding: 0 3px;
      border-radius: 2px;
      background: linear-gradient(transparent 58%, color-mix(in srgb, ${safeAccent} 18%, transparent) 58%, color-mix(in srgb, ${safeAccent} 18%, transparent) 94%, transparent 94%);
    }
    /* 真·一字一格方格稿纸 */
    .gz-para {
      display: flex;
      flex-wrap: wrap;
      align-content: flex-start;
      margin: 0 0 18px;
      border-left: 1px solid rgba(78, 122, 89, 0.34);
    }
    .gz-para.gz-signoff {
      justify-content: flex-end;
      border-left: none;
      margin-bottom: 10px;
    }
    .gz-cell {
      width: 34px;
      height: 38px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-top: 1px solid rgba(78, 122, 89, 0.34);
      border-right: 1px solid rgba(78, 122, 89, 0.34);
      border-bottom: 1px solid rgba(78, 122, 89, 0.34);
      margin-top: -1px;
      font-size: 18px;
      line-height: 1;
      flex: 0 0 34px;
    }
    .gz-para.gz-signoff .gz-cell:first-child { border-left: 1px solid rgba(78, 122, 89, 0.34); }
    .gz-cell.gz-ascii { font-size: 12.5px; letter-spacing: -0.02em; font-family: Georgia, "Times New Roman", serif; }
    .gz-cell.gz-strong { font-weight: 700; color: ${safeAccent}; background: color-mix(in srgb, ${safeAccent} 10%, transparent); }
    .gz-cell.gz-em { font-style: italic; }
    .gz-cell.gz-code { font-size: 11px; font-family: ui-monospace, SFMono-Regular, monospace; }
    /* 引用金句与复古相纸插图 */
    .letter-body blockquote {
      position: relative;
      margin: ${ornament === "classic" ? "var(--rule-step) 0" : "1.6em 0"};
      padding: ${ornament === "classic" ? "0 22px" : "16px 22px 16px 28px"};
      border-left: 3.5px solid ${safeAccent};
      background: ${ornament === "classic" ? safePaperBg : "rgba(128, 102, 74, 0.08)"};
      border-radius: 0 8px 8px 0;
    }
    .letter-body blockquote::before {
      content: "“";
      position: absolute;
      left: 8px;
      top: -6px;
      font-size: 28px;
      line-height: 1;
      color: ${safeAccent};
      opacity: 0.38;
      font-family: Georgia, serif;
    }
    .letter-body blockquote p:last-child { margin-bottom: 0; }
    .letter-figure {
      margin: ${ornament === "classic" ? "var(--rule-step) auto" : "2em auto"};
      padding: 12px 12px 16px;
      max-width: 82%;
      background: #fffdf9;
      border: 1px solid rgba(110, 90, 70, 0.22);
      border-radius: 4px;
      box-shadow: 0 12px 28px rgba(34, 24, 16, 0.14);
      text-align: center;
      position: relative;
      z-index: 2;
    }
    .letter-figure img {
      display: block;
      width: 100%;
      max-height: 440px;
      object-fit: cover;
      border-radius: 2px;
    }
    .letter-figure figcaption {
      margin-top: 10px;
      font-size: 12.5px;
      line-height: 1.5;
      color: ${safeInk};
      opacity: 0.72;
      font-style: italic;
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", Georgia, serif;
    }
    .letter-body ul, .letter-body ol { margin: ${ornament === "classic" ? "0 0 var(--rule-step) 0" : "1em 0 1.3em"}; padding-left: 1.8em; }
    .letter-body li { margin-bottom: ${ornament === "classic" ? "0" : "0.4em"}; line-height: ${ornament === "classic" ? "var(--rule-step)" : "inherit"}; }
    .letter-body code {
      font-family: ui-monospace, SFMono-Regular, monospace;
      font-size: 0.8em;
      padding: 1px 6px;
      background: rgba(0, 0, 0, 0.06);
      border-radius: 3px;
    }
    /* 古典花饰分隔符 */
    .divider {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 14px;
      height: ${ornament === "classic" ? "var(--rule-step)" : "auto"};
      margin: ${ornament === "classic" ? "var(--rule-step) auto" : "2.2em auto"};
      color: ${safeAccent};
      opacity: 0.72;
      font-size: 13px;
      letter-spacing: 0.25em;
      font-family: Georgia, "Songti SC", serif;
      background: ${ornament === "classic" ? safePaperBg : "transparent"};
    }
    .divider::before,
    .divider::after {
      content: "";
      flex: 1;
      max-width: 140px;
      height: 1px;
      background: linear-gradient(90deg, transparent, ${safeBorder}, transparent);
    }
    /* 落款页脚 */
    .footer {
      margin-top: 48px;
      padding-top: 18px;
      border-top: 1px dashed ${safeBorder};
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 10px 18px;
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
      font-size: 12px;
      opacity: 0.72;
    }
    .footer-sign { display: flex; align-items: center; gap: 14px; }
    @media (max-width: 680px) {
      body { padding: 14px 10px 44px; }
      .topbar { border-radius: 16px; padding: 10px 14px; flex-direction: column; align-items: flex-start; }
      .desk-stage { padding: 4px; }
      .paper-stack::before, .paper-stack::after { display: none; }
      .paper { padding: ${ornament === "classic" ? "36px 20px 32px 34px" : "36px 22px 32px"}; }
      .paper-inner-frame { padding: ${ornament === "guofeng" || ornament === "parchment" ? "16px 14px" : "0"}; }
    }
    @media print {
      body { background: #fff !important; padding: 0 !important; }
      .topbar, .paper-stack::before, .paper-stack::after { display: none !important; }
      .desk-stage { max-width: 100%; margin: 0; padding: 0; }
      .paper { box-shadow: none !important; border-radius: 0; padding: 28px 34px; }
    }
  </style>
</head>
<body>
  <nav class="topbar" aria-label="信纸操作栏">
    <div class="topbar-meta">
      <span class="topbar-tag">${escapeHtml(tpl.name)}</span>
      <span>${escapeHtml(dateSpan)}</span>
      <span>· ${escapeHtml(countLabel)}</span>
    </div>
    <div class="topbar-actions">
      <a class="top-btn" href="/">返回手札工坊</a>
      <button class="top-btn primary" type="button" onclick="window.print()">打印 / 存为 PDF</button>
    </div>
  </nav>
  <div class="desk-stage">
    <div class="paper-stack">
      <article class="paper orn-${escapeHtml(ornament)}">
        ${cornersHtml}
        <div class="paper-inner-frame">
          <header class="header">
            <div class="header-left">
              <span class="header-kicker">${escapeHtml(headerSubtitle)}</span>
              <span class="header-date">${escapeHtml(tpl.name)} · ${escapeHtml(dateSpan)}</span>
            </div>
            ${sealHtml}
          </header>
          <main class="letter-body">${renderedBody}</main>
          <footer class="footer">
            <span>${escapeHtml(generatedDate)} · ${escapeHtml(countLabel)}</span>
            <span class="footer-sign">${escapeHtml(params.model)}</span>
          </footer>
        </div>
      </article>
    </div>
  </div>
</body>
</html>`;
}
