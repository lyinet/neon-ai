// 2026 岁末来信 · 私人手札工坊 前端交互脚本（零外部框架，原生 JS）

const I18N = window.LetterI18n;
const t = (key, vars) => (I18N ? I18N.t(key, vars) : key);
const uiLocale = () => I18N ? I18N.getLang() : "en";
// The existing letter API accepts two writing languages.
const uiLang = () => uiLocale() === "zh-TW" ? "zh" : uiLocale();
const isEnUi = () => uiLang() === "en";
const getTplMeta = (tpl) =>
  I18N && tpl
    ? I18N.getTemplateMeta(tpl)
    : { name: tpl?.name || "", description: tpl?.description || "", badge: tpl?.category || "" };

const state = {
  defaultPrompt: "",
  defaultPromptZh: "",
  defaultPromptEn: "",
  latestMarkdown: "",
  latestUpdatedAt: null,
  lettersByLang: {
    zh: { exists: false, markdown: "", updatedAt: null, htmlExists: false },
    en: { exists: false, markdown: "", updatedAt: null, htmlExists: false },
  },
  viewingLetterLang: uiLang(),
  viewingHistory: false,
  currentHistoryRecord: null,
  currentMarkdown: "",
  currentLabel: "",
  templates: [],
  defaultTemplateId: "cn-guofeng",
  activeTemplateId: "cn-guofeng",
  activeLanguage: uiLang(),
  fontSizeScale: "md", // sm | md | lg
  fontMode: "art",     // art | serif
  settings: null,
  localClis: [],
  corpus: null,
  dossier: null,
  history: [],
  historyDbError: null,
  imports: [],
  guides: [],
  portrait: null,
  capsules: [],
  capsuleMoodKey: "capsule.moodCalm",
  posterRatio: "portrait",
  posterQuotes: [],
  posterImageUrl: "",
  lastStatus: null,
  pollTimer: null,
  wasRunning: false,
  loadedFonts: new Set(),
};

function formatLengthStat(md) {
  const s = (md || "").trim();
  if (!s) return "";
  if (isChineseText(s)) {
    const count = s.replace(/\s+/g, "").length;
    return t("letter.charCountZh", { count });
  }
  const words = s.split(/\s+/).filter(Boolean).length;
  return t("letter.wordCountEn", { count: words });
}

const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove("show"), 2600);
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtTime(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString("zh-CN", { hour12: false });
}

function fmtShortDate(iso) {
  if (!iso) return "2026";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

function fmtBytes(n) {
  const num = Number(n) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / 1024 / 1024).toFixed(2)} MB`;
}

// 检测正文是否以中文为主
function isChineseText(md) {
  return ((md || "").match(/[\u4e00-\u9fff]/g) || []).length >= 30;
}

// 将一段文本切分为真实稿纸方格 token（中文/标点 1 格，2~3 ASCII 字符合并 1 格）
function splitIntoGridTokens(text) {
  const tokens = [];
  let asciiBuf = "";
  const flushAscii = () => {
    if (!asciiBuf) return;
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
    if (ch === "\n") { flushAscii(); continue; }
    if (/[ -~]/.test(ch)) {
      if (ch === " ") { flushAscii(); continue; }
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

// 将中文段落渲染为真实“一字一格”稿纸容器
function renderGaozhiParagraph(lines, indentTwo, isSignoff) {
  const joined = lines.join(" ").trim();
  const segments = [];
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|(?<!\*)\*[^*]+\*(?!\*))/g;
  let lastIdx = 0;
  let m;
  while ((m = tokenRe.exec(joined)) !== null) {
    if (m.index > lastIdx) segments.push({ text: joined.slice(lastIdx, m.index), cls: "" });
    const raw = m[0];
    if (raw.startsWith("**")) segments.push({ text: raw.slice(2, -2), cls: " gz-strong" });
    else if (raw.startsWith("`")) segments.push({ text: raw.slice(1, -1), cls: " gz-code" });
    else segments.push({ text: raw.slice(1, -1), cls: " gz-em" });
    lastIdx = tokenRe.lastIndex;
  }
  if (lastIdx < joined.length) segments.push({ text: joined.slice(lastIdx), cls: "" });

  const cells = [];
  if (indentTwo) {
    cells.push('<span class="gz-cell gz-indent" aria-hidden="true"></span>');
    cells.push('<span class="gz-cell gz-indent" aria-hidden="true"></span>');
  }
  for (const seg of segments) {
    for (const tk of splitIntoGridTokens(seg.text)) {
      const asciiCls = /^[!-~]+$/.test(tk) && tk.length > 1 ? " gz-ascii" : "";
      cells.push(`<span class="gz-cell${seg.cls}${asciiCls}">${esc(tk)}</span>`);
    }
  }
  return `<div class="gz-para${isSignoff ? " gz-signoff" : ""}">${cells.join("")}</div>`;
}

// 轻量安全 Markdown 渲染器（支持 ####、**重点**、> 引用、本地插图、中文首行空两格、真稿纸方格）
function renderMarkdown(md, opts = {}) {
  if (!md || !md.trim()) {
    return '<div class="empty"><p style="font-size:15px;color:var(--ink);">桌案上的信纸还留着空白。</p><p>点击右上角「生成新长信」，开启一次全盘 AI 记忆扫描与年度长信写作吧。</p></div>';
  }
  const ornament = opts.ornament || "minimal";
  const isZh = typeof opts.isZh === "boolean" ? opts.isZh : isChineseText(md);
  const isGaozhi = ornament === "gaozhi" && isZh;

  const inline = (t) =>
    esc(t)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, "<em>$1</em>");

  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let inUl = [];
  let inOl = [];
  let quoteBuf = [];
  let paraBuf = [];

  const flushPara = () => { if (paraBuf.length) { blocks.push({ t: "p", lines: paraBuf }); paraBuf = []; } };
  const flushQuote = () => { if (quoteBuf.length) { blocks.push({ t: "q", lines: quoteBuf }); quoteBuf = []; } };
  const closeLists = () => {
    if (inUl.length) { blocks.push({ t: "ul", lines: inUl }); inUl = []; }
    if (inOl.length) { blocks.push({ t: "ol", lines: inOl }); inOl = []; }
  };

  for (const raw of lines) {
    const trimmed = raw.trimEnd().trim();
    if (!trimmed) { flushPara(); flushQuote(); closeLists(); continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) { flushPara(); flushQuote(); closeLists(); blocks.push({ t: "hr" }); continue; }
    const imgM = trimmed.match(/^!\[([^\]]*)\]\((\/reports\/images\/[a-zA-Z0-9._-]+\.(?:png|jpe?g|webp))\)$/i);
    if (imgM) { flushPara(); flushQuote(); closeLists(); blocks.push({ t: "img", caption: imgM[1].trim(), src: imgM[2] }); continue; }
    const h = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (h) { flushPara(); flushQuote(); closeLists(); blocks.push({ t: "h", lv: Math.min(4, h[1].length), text: h[2] }); continue; }
    if (trimmed.startsWith(">")) { flushPara(); closeLists(); quoteBuf.push(trimmed.replace(/^>\s?/, "")); continue; }
    const ul = trimmed.match(/^[-*+]\s+(.+)$/);
    if (ul) { flushPara(); flushQuote(); if (inOl.length) { blocks.push({ t: "ol", lines: inOl }); inOl = []; } inUl.push(ul[1]); continue; }
    const ol = trimmed.match(/^\d+\.\s+(.+)$/);
    if (ol) { flushPara(); flushQuote(); if (inUl.length) { blocks.push({ t: "ul", lines: inUl }); inUl = []; } inOl.push(ol[1]); continue; }
    flushQuote(); closeLists();
    paraBuf.push(trimmed);
  }
  flushPara(); flushQuote(); closeLists();

  const total = blocks.length;
  return blocks
    .map((b, idx) => {
      if (b.t === "hr") return "<hr/>";
      if (b.t === "img") return `<figure class="letter-figure"><img src="${esc(b.src)}" alt="${esc(b.caption || "岁末插画")}" loading="lazy"/>${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ""}</figure>`;
      if (b.t === "h") return `<h${b.lv}>${inline(b.text)}</h${b.lv}>`;
      if (b.t === "q") return `<blockquote><p class="no-indent">${b.lines.map(inline).join("<br/>")}</p></blockquote>`;
      if (b.t === "ul") return `<ul>${b.lines.map((i) => `<li>${inline(i)}</li>`).join("")}</ul>`;
      if (b.t === "ol") return `<ol>${b.lines.map((i) => `<li>${inline(i)}</li>`).join("")}</ol>`;

      const plain = b.lines.join(" ").replace(/[*`]/g, "").trim();
      const isSalutation = isZh && idx === 0 && plain.length <= 18 && /[：:。！!，,]$/.test(plain);
      const isSignoff = isZh && idx >= total - 2 && total >= 4 && plain.length <= 30 && !/[。！？]$/.test(plain);
      if (isGaozhi) {
        return renderGaozhiParagraph(b.lines, !isSalutation && !isSignoff, isSignoff);
      }
      const cls = isSalutation ? "no-indent salutation" : isSignoff ? "no-indent signoff" : "";
      return `<p${cls ? ` class="${cls}"` : ""}>${b.lines.map(inline).join("<br/>")}</p>`;
    })
    .join("\n");
}

// 兼容提取模板视觉字段（含 pipeline 新增的 previewSample / textureSize / ornamentStyle / paperShadow）
function pickTplStyle(tpl) {
  if (!tpl) return {};
  const id = tpl.id || "";
  const fallbackOrnament = id.includes("guofeng")
    ? "guofeng"
    : id.includes("gaozhi")
      ? "gaozhi"
      : id.includes("parchment")
        ? "parchment"
        : id.includes("kraft")
          ? "kraft"
          : id.includes("linen")
            ? "linen"
            : id.includes("classic")
              ? "classic"
              : "minimal";
  const fallbackTexSize = id === "cn-gaozhi"
    ? "38px 38px"
    : id === "cn-classic"
      ? "100% 36px"
      : id === "cn-guofeng"
        ? "24px 24px, 64px 100%"
        : "auto";

  return {
    pageBg: tpl.pageBg || "#efe7da",
    paperBg: tpl.paperBg || "#fffdf8",
    paperTexture: tpl.paperTexture || "none",
    textureSize: tpl.textureSize || fallbackTexSize,
    paperShadow: tpl.paperShadow || "",
    inkColor: tpl.inkColor || "#2a241f",
    accentColor: tpl.accentColor || "#a8422b",
    borderColor: tpl.borderColor || "#e3d7c3",
    borderStyle: tpl.borderStyle || "1px solid #e3d7c3",
    fontFamily: tpl.fontFamily || '"Songti SC", "Noto Serif SC", Georgia, serif',
    headingFont: tpl.headingFont || tpl.fontFamily || '"Songti SC", Georgia, serif',
    fontSize: tpl.fontSize || "17.5px",
    lineHeight: tpl.lineHeight || "2.02",
    fontUrl: tpl.fontUrl || "",
    sealText: tpl.sealText || "",
    sealStyle: tpl.sealStyle || (tpl.locale === "en" ? "wax" : "chinese"),
    previewSample: tpl.previewSample || (tpl.locale === "en" ? "Dear 2026" : "见字如面"),
    ornamentStyle: tpl.ornamentStyle || fallbackOrnament,
  };
}

// 安全预加载 Google Fonts（仅允许 fonts.googleapis.com）
function ensureFontLoaded(url) {
  if (!url || state.loadedFonts.has(url)) return;
  if (!/^https:\/\/fonts\.googleapis\.com\/css2?\?/i.test(url)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = url;
  document.head.appendChild(link);
  state.loadedFonts.add(url);
}

// 实时计算阅读字号（在模板基准字号上按 小/中/大 微调）
function computeReadingFontSize(baseSize) {
  const num = parseFloat(baseSize) || 17.5;
  const delta = state.fontSizeScale === "sm" ? -2 : state.fontSizeScale === "lg" ? 2.5 : 0;
  return `${Math.max(14, Math.min(26, num + delta))}px`;
}

// 应用当前信纸模板到桌案与信笺舞台
function applyTemplatePreview(templateId, animate = true) {
  const tpl = state.templates.find((t) => t.id === templateId) || state.templates[0];
  if (!tpl) return;
  state.activeTemplateId = tpl.id;

  const st = pickTplStyle(tpl);
  ensureFontLoaded(st.fontUrl);

  const desk = $("paperDesk");
  const stack = $("paperStack");
  const paper = $("letterPaper");

  desk.style.background = st.pageBg;
  stack.style.setProperty("--stack-sheet-bg", st.paperBg);
  paper.dataset.ornament = st.ornamentStyle;
  paper.dataset.contentLang = isChineseText(state.currentMarkdown) ? "zh" : "en";
  paper.style.setProperty("--tpl-accent", st.accentColor);
  paper.style.setProperty("--tpl-paper-bg", st.paperBg);

  // 方格稿纸格距与横线信纸行高随字号档位严格同步
  const ruleStep = state.fontSizeScale === "sm" ? 34 : state.fontSizeScale === "lg" ? 44 : 38;
  const gzCellW = state.fontSizeScale === "sm" ? 30 : state.fontSizeScale === "lg" ? 38 : 34;
  const gzCellH = state.fontSizeScale === "sm" ? 34 : state.fontSizeScale === "lg" ? 42 : 38;
  const gzFont = state.fontSizeScale === "sm" ? 16 : state.fontSizeScale === "lg" ? 20 : 18;
  paper.style.setProperty("--rule-step", `${ruleStep}px`);
  paper.style.setProperty("--gz-cell-w", `${gzCellW}px`);
  paper.style.setProperty("--gz-cell-h", `${gzCellH}px`);
  paper.style.setProperty("--gz-font-size", `${gzFont}px`);

  paper.style.backgroundColor = st.paperBg;
  paper.style.backgroundImage = st.paperTexture && st.paperTexture !== "none" ? st.paperTexture : "none";
  paper.style.backgroundSize = st.textureSize || "auto";
  paper.style.color = st.inkColor;
  paper.style.border = st.borderStyle.includes(" ") ? st.borderStyle : `1px solid ${st.borderColor}`;
  if (st.paperShadow) paper.style.boxShadow = st.paperShadow;
  else paper.style.boxShadow = "";

  const serifFallback =
    tpl.locale === "en"
      ? '"Cormorant Garamond", Georgia, "Times New Roman", serif'
      : '"Songti SC", "STSong", "Noto Serif SC", Georgia, serif';
  const activeBodyFont = state.fontMode === "serif" ? serifFallback : st.fontFamily;
  const activeHeadFont = state.fontMode === "serif" ? serifFallback : st.headingFont;

  paper.style.fontFamily = activeBodyFont;
  paper.style.fontSize = st.ornamentStyle === "classic"
    ? `${state.fontSizeScale === "sm" ? 15.5 : state.fontSizeScale === "lg" ? 19.5 : 17}px`
    : computeReadingFontSize(st.fontSize);
  paper.style.lineHeight = st.ornamentStyle === "classic" ? `${ruleStep}px` : st.lineHeight;

  $("dynamicTemplateStyle").textContent = `
    #letterPaper h1, #letterPaper h2, #letterPaper h3, #letterPaper h4 { font-family: ${activeHeadFont}; color: ${st.inkColor}; }
    #letterPaper blockquote { border-left-color: ${st.accentColor}; }
  `;

  // 根据当前模板形态重绘正文（确保切换至方格稿纸时立即生成真·一字一格）
  if (state.currentMarkdown) {
    $("letterPaperInner").innerHTML = renderMarkdown(state.currentMarkdown, {
      ornament: st.ornamentStyle,
      isZh: isChineseText(state.currentMarkdown),
    });
    enhanceLetterBlockquotes();
  }

  $("paperHeadLeft").textContent =
    tpl.locale === "en" || isEnUi() ? "2026 · Year-End Letter" : "二零二六 · 岁末致信";
  const tplMeta = getTplMeta(tpl);
  $("paperHeadRight").textContent = `${tplMeta.name}${tplMeta.badge ? " · " + tplMeta.badge : ""}`;
  $("paperOrnamentDiv").textContent = tpl.locale === "en" ? "✦ ❦ ✦" : "· ◈ ·";

  const stamp = $("letterStamp");
  if (st.sealText && st.sealStyle !== "none") {
    stamp.style.display = "flex";
    const metaDesc =
      tpl.locale === "en" || isEnUi()
        ? `Written at the close of 2026 · ${tplMeta.name}`
        : `写于 2026 年岁末 · ${tplMeta.name}`;
    const sealHtml =
      st.sealStyle === "wax"
        ? `<span class="seal-wax" aria-hidden="true">${esc(st.sealText)}</span>`
        : `<span class="seal-cn" aria-hidden="true">${esc(st.sealText)}</span>`;
    stamp.innerHTML = `<span style="opacity:.72;">${esc(metaDesc)}</span>${sealHtml}`;
  } else {
    stamp.style.display = "none";
  }

  if (animate) {
    paper.classList.remove("reveal");
    void paper.offsetWidth;
    paper.classList.add("reveal");
  }

  if ($("runTemplateSelect")) $("runTemplateSelect").value = tpl.id;
  const printLang = state.viewingHistory ? "" : `&lang=${encodeURIComponent(state.viewingLetterLang)}`;
  $("openHtmlBtn").href = `/reports/letter-2026.html?template=${encodeURIComponent(tpl.id)}${printLang}`;

  document.querySelectorAll(".mini-sheet").forEach((el) => {
    el.classList.toggle("active", el.dataset.id === tpl.id);
  });
}

function showLetter(markdown, label, metaText, isHistory = false) {
  state.currentMarkdown = markdown || "";
  state.currentLabel = label;
  state.viewingHistory = Boolean(isHistory);
  $("letterSourceBadge").textContent = label;
  $("letterMetaInfo").textContent = metaText || formatLengthStat(state.currentMarkdown) || t("letter.defaultMeta");
  $("backLatestBtn").style.display = isHistory ? "inline-flex" : "none";
  const tpl = state.templates.find((tItem) => tItem.id === state.activeTemplateId);
  const st = pickTplStyle(tpl);
  const isZh = state.currentMarkdown ? isChineseText(state.currentMarkdown) : !isEnUi();
  $("letterPaper").dataset.contentLang = isZh ? "zh" : "en";
  if (!state.currentMarkdown.trim()) {
    $("letterPaperInner").innerHTML = `<div class="empty"><p>${esc(t("letter.paperEmpty"))}</p></div>`;
  } else {
    $("letterPaperInner").innerHTML = renderMarkdown(state.currentMarkdown, { ornament: st.ornamentStyle, isZh });
    enhanceLetterBlockquotes();
  }
}

// 同步信件版本胶囊与阅读正文（双语并存一键互切）
function syncLetterLangChips() {
  if (!$("letterLangSeg")) return;
  $("letterLangSeg").querySelectorAll(".seg-btn").forEach((b) => {
    b.classList.toggle("active", !state.viewingHistory && b.dataset.letterLang === state.viewingLetterLang);
  });
}

function pickBestTemplateForLang(lang) {
  const cur = state.templates.find((x) => x.id === state.activeTemplateId);
  if (cur && cur.locale === lang) return cur.id;
  if (lang === "en") {
    const preferred = state.templates.find((x) => x.id === "en-kraft") ||
      state.templates.find((x) => x.id === "en-parchment") ||
      state.templates.find((x) => x.locale === "en");
    return preferred ? preferred.id : state.activeTemplateId;
  }
  const preferredZh = state.templates.find((x) => x.id === state.defaultTemplateId && x.locale === "zh") ||
    state.templates.find((x) => x.id === "cn-guofeng") ||
    state.templates.find((x) => x.locale === "zh");
  return preferredZh ? preferredZh.id : state.activeTemplateId;
}

function switchLetterLanguage(lang, opts = {}) {
  const targetLang = lang === "en" ? "en" : "zh";
  const { autoTemplate = true, animate = true } = opts;
  state.viewingLetterLang = targetLang;
  state.viewingHistory = false;
  state.currentHistoryRecord = null;
  state.activeLanguage = targetLang;
  if ($("runLangSelect")) $("runLangSelect").value = targetLang;

  // 若用户未手动改写提示词，自动同步对应语言默认提示词
  if ($("promptEditor")) {
    const curVal = $("promptEditor").value.trim();
    const isDefaultOrEmpty =
      !curVal ||
      curVal === (state.defaultPromptZh || "").trim() ||
      curVal === (state.defaultPromptEn || "").trim() ||
      curVal === (state.defaultPrompt || "").trim();
    if (isDefaultOrEmpty) {
      const nextPrompt = targetLang === "en"
        ? (state.defaultPromptEn || state.defaultPrompt)
        : (state.defaultPromptZh || state.defaultPrompt);
      if (nextPrompt) $("promptEditor").value = nextPrompt;
    }
  }

  const info = state.lettersByLang[targetLang];
  let md = info?.exists ? info.markdown : "";
  let updatedAt = info?.updatedAt || null;
  if (!md && targetLang === "zh" && state.latestMarkdown && isChineseText(state.latestMarkdown)) {
    md = state.latestMarkdown;
    updatedAt = state.latestUpdatedAt;
  }
  if (!md && targetLang === "en" && state.latestMarkdown && !isChineseText(state.latestMarkdown)) {
    md = state.latestMarkdown;
    updatedAt = state.latestUpdatedAt;
  }

  const label = targetLang === "en" ? t("letter.sourceLocalEn") : t("letter.sourceLocalZh");
  const meta = md
    ? `${updatedAt ? fmtTime(updatedAt) + " · " : ""}${formatLengthStat(md)}`
    : t("letter.defaultMeta");

  if (autoTemplate && state.templates.length) {
    state.activeTemplateId = pickBestTemplateForLang(targetLang);
  }
  showLetter(md, label, meta, false);
  syncLetterLangChips();
  if (state.templates.length) {
    applyTemplatePreview(state.activeTemplateId, animate);
  }
}

if ($("letterLangSeg")) {
  $("letterLangSeg").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    switchLetterLanguage(btn.dataset.letterLang, { autoTemplate: true, animate: true });
  });
}

// 阅读舒适度微调与专注读信模式
$("fontSizeSeg").addEventListener("click", (e) => {
  const btn = e.target.closest(".seg-btn");
  if (!btn) return;
  state.fontSizeScale = btn.dataset.size;
  $("fontSizeSeg").querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
  applyTemplatePreview(state.activeTemplateId, false);
});

$("fontModeSeg").addEventListener("click", (e) => {
  const btn = e.target.closest(".seg-btn");
  if (!btn) return;
  state.fontMode = btn.dataset.mode;
  $("fontModeSeg").querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
  applyTemplatePreview(state.activeTemplateId, false);
});

function setFocusMode(on) {
  document.body.classList.toggle("focus-mode", on);
}
$("focusModeBtn").onclick = () => setFocusMode(true);
$("exitFocusBtn").onclick = () => setFocusMode(false);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if ($("envelopeOverlay")?.classList.contains("open")) {
      closeEnvelopeRitual();
    } else if ($("posterModal")?.classList.contains("open")) {
      closePosterModal();
    } else if ($("welcomeOverlay")?.classList.contains("open")) {
      closeWelcome();
    } else if (document.body.classList.contains("focus-mode")) {
      setFocusMode(false);
    }
  }
});

// 双语欢迎引导页与顶栏中/英切换胶囊
const WELCOME_SEEN_KEY = "year_letter_welcome_seen";

function syncLangButtons(lang) {
  const cur = lang || uiLocale();
  if ($("recapBtn")) $("recapBtn").href = "/recap-demo.html?lang=" + encodeURIComponent(cur);
  document.querySelectorAll("#langSwitch .lang-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.lang === cur);
  });
  if ($("welcomeLangZh")) $("welcomeLangZh").classList.toggle("active", cur !== "en");
  if ($("welcomeLangEn")) $("welcomeLangEn").classList.toggle("active", cur === "en");
}

function openWelcome() {
  if (!$("welcomeOverlay")) return;
  syncLangButtons(uiLocale());
  if ($("welcomeDontShowCheck")) {
    $("welcomeDontShowCheck").checked = Boolean(localStorage.getItem(WELCOME_SEEN_KEY)) || true;
  }
  $("welcomeOverlay").classList.add("open");
}

function closeWelcome() {
  if (!$("welcomeOverlay")) return;
  $("welcomeOverlay").classList.remove("open");
  try {
    if ($("welcomeDontShowCheck")?.checked) {
      localStorage.setItem(WELCOME_SEEN_KEY, "1");
    } else {
      localStorage.removeItem(WELCOME_SEEN_KEY);
    }
  } catch {
    // 忽略存储限制
  }
}

if ($("langSwitch")) {
  $("langSwitch").addEventListener("click", (e) => {
    const btn = e.target.closest(".lang-btn");
    if (!btn || !I18N) return;
    if (btn.dataset.lang === uiLocale()) return;
    I18N.setLang(btn.dataset.lang);
    showToast(t("toast.langSwitched"));
  });
}
if ($("welcomeLangZh")) {
  $("welcomeLangZh").onclick = () => { if (I18N) I18N.setLang("zh"); };
}
if ($("welcomeLangEn")) {
  $("welcomeLangEn").onclick = () => { if (I18N) I18N.setLang("en"); };
}
if ($("openWelcomeBtn")) $("openWelcomeBtn").onclick = openWelcome;
if ($("welcomeCloseBtn")) $("welcomeCloseBtn").onclick = closeWelcome;
if ($("welcomeEnterBtn")) {
  $("welcomeEnterBtn").onclick = () => {
    closeWelcome();
    switchTab("letter");
  };
}
if ($("welcomeIntegrationsBtn")) {
  $("welcomeIntegrationsBtn").onclick = () => {
    closeWelcome();
    switchTab("integrations");
  };
}
if ($("welcomeOverlay")) {
  $("welcomeOverlay").addEventListener("click", (e) => {
    if (e.target === $("welcomeOverlay")) closeWelcome();
  });
}

// 顶部 Tab 切换
function switchTab(name) {
  if (document.body.classList.contains("focus-mode")) setFocusMode(false);
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  if (name === "imports") loadImports();
  if (name === "archive") loadArchive();
  if (name === "history") {
    loadLetters();
    loadCapsules();
  }
  if (name === "integrations") loadIntegrations();
  if (name === "settings") {
    loadTemplates();
    loadSettings();
  }
}

$("tabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (btn) switchTab(btn.dataset.tab);
});

$("toggleConsoleBtn").onclick = () => {
  switchTab("letter");
  $("consoleDrawer").classList.toggle("open");
};
$("closeConsoleBtn").onclick = () => $("consoleDrawer").classList.remove("open");

// 渲染模板画廊、下拉与模板工坊（纯同步渲染，供语言切换重绘）
function renderTemplatesUI() {
  const defaultId = state.defaultTemplateId || "cn-guofeng";
  const customTag = isEnUi() ? "Custom" : "自定义";

  const optsHtml = state.templates
    .map((tpl) => {
      const m = getTplMeta(tpl);
      return `<option value="${esc(tpl.id)}">${esc(m.name)}${tpl.locale === "en" ? " (EN)" : ""}${tpl.builtin ? "" : " · " + customTag}</option>`;
    })
    .join("");
  $("runTemplateSelect").innerHTML = optsHtml;
  $("settingDefaultTemplate").innerHTML = optsHtml;

  const strip = $("stationeryStrip");
  strip.innerHTML = state.templates
    .map((tpl) => {
      const st = pickTplStyle(tpl);
      const m = getTplMeta(tpl);
      const tex = st.paperTexture && st.paperTexture !== "none" ? `background-image:${esc(st.paperTexture)};background-size:${esc(st.textureSize)};` : "";
      return `
        <button class="mini-sheet" type="button" data-id="${esc(tpl.id)}" title="${esc(m.name)} · ${esc(m.description)}">
          <div class="mini-sheet-canvas" style="background-color:${esc(st.paperBg)};${tex}color:${esc(st.inkColor)};border-bottom:1px solid ${esc(st.borderColor)};">
            ${st.sealStyle !== "none" ? `<span class="mini-sheet-seal" style="background:${esc(st.accentColor)};"></span>` : ""}
            <div class="mini-sheet-sample" style="font-family:${esc(st.headingFont)};">${esc(st.previewSample)}</div>
          </div>
          <div class="mini-sheet-foot">
            <span>${esc(m.name)}</span>
            <span style="font-size:10px;color:var(--muted);font-weight:400;">${tpl.locale === "en" ? "EN" : "中"}</span>
          </div>
        </button>`;
    })
    .join("");
  strip.querySelectorAll(".mini-sheet").forEach((btn) => {
    btn.onclick = () => {
      applyTemplatePreview(btn.dataset.id, true);
      const picked = state.templates.find((x) => x.id === btn.dataset.id);
      if (picked) showToast(t("toast.templateSwitched", { name: getTplMeta(picked).name }));
    };
  });

  const gallery = $("templatesGallery");
  gallery.innerHTML = state.templates
    .map((tpl) => {
      const st = pickTplStyle(tpl);
      const m = getTplMeta(tpl);
      const isDefault = tpl.id === defaultId;
      const tex = st.paperTexture && st.paperTexture !== "none" ? `background-image:${esc(st.paperTexture)};background-size:${esc(st.textureSize)};` : "";
      return `
        <div class="tpl-card">
          <div class="tpl-stage-preview" style="background-color:${esc(st.paperBg)};${tex}color:${esc(st.inkColor)};border:${esc(st.borderStyle)};">
            <span class="badge tpl-badge-float ${isDefault ? "b-ok" : tpl.builtin ? "b-muted" : "b-accent"}">${esc(isDefault ? t("settings.badgeDefault") : tpl.builtin ? t("settings.badgeBuiltin") : t("settings.badgeCustom"))}</span>
            <div style="font-family:${esc(st.headingFont)};font-size:21px;line-height:1.25;padding-right:54px;">${esc(st.previewSample)}</div>
            <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:8px;">
              <span style="font-family:${esc(st.fontFamily)};font-size:12px;opacity:.82;">${tpl.locale === "en" ? "A warm letter from 2026..." : "见字如晤，岁末长信如约而至..."}</span>
              ${st.sealText && st.sealStyle !== "none" ? `<span class="tpl-card-seal" style="color:${esc(st.accentColor)};border-color:${esc(st.accentColor)};">${esc(st.sealText)}</span>` : ""}
            </div>
          </div>
          <div>
            <div class="row-wrap" style="justify-content:space-between;margin-bottom:4px;">
              <strong style="font-size:14px;">${esc(m.name)}</strong>
              <span style="font-size:11px;color:var(--muted);">${esc(m.badge)}</span>
            </div>
            <div style="font-size:12px;color:var(--muted);min-height:36px;">${esc(m.description)}</div>
          </div>
          <div class="row-wrap">
            <button class="btn btn-sm tpl-preview-btn" type="button" data-id="${esc(tpl.id)}">${esc(t("settings.previewBtn"))}</button>
            <button class="btn btn-sm tpl-default-btn" type="button" data-id="${esc(tpl.id)}" ${isDefault ? "disabled" : ""}>${esc(t("settings.setDefaultBtn"))}</button>
            ${tpl.builtin ? "" : `<button class="btn btn-sm btn-danger tpl-del-btn" type="button" data-id="${esc(tpl.id)}">${esc(t("settings.deleteBtn"))}</button>`}
          </div>
        </div>`;
    })
    .join("");

  gallery.querySelectorAll(".tpl-preview-btn").forEach((b) => {
    b.onclick = () => {
      applyTemplatePreview(b.dataset.id, true);
      switchTab("letter");
      const picked = state.templates.find((x) => x.id === b.dataset.id);
      showToast(t("toast.templateSwitched", { name: getTplMeta(picked).name }));
    };
  });
  gallery.querySelectorAll(".tpl-default-btn").forEach((b) => {
    b.onclick = async () => {
      const r = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defaultTemplateId: b.dataset.id }),
      });
      if (r.ok) {
        state.defaultTemplateId = b.dataset.id;
        applyTemplatePreview(b.dataset.id, false);
        await loadTemplates();
        const picked = state.templates.find((x) => x.id === b.dataset.id);
        showToast(t("toast.templateDefaultSet", { name: getTplMeta(picked).name }));
      }
    };
  });
  gallery.querySelectorAll(".tpl-del-btn").forEach((b) => {
    b.onclick = async () => {
      const r = await fetch("/api/templates/" + encodeURIComponent(b.dataset.id), { method: "DELETE" });
      const d = await r.json();
      if (!r.ok) return showToast(t("toast.opFailed", { err: d.error || "" }));
      showToast(t("toast.templateDeleted"));
      await loadTemplates();
    };
  });

  const targetId = state.templates.some((x) => x.id === state.activeTemplateId) ? state.activeTemplateId : defaultId;
  applyTemplatePreview(targetId, false);
  $("settingDefaultTemplate").value = defaultId;
}

// 加载模板列表并渲染微型实体信纸预览画廊 + 设置页模板工坊
async function loadTemplates() {
  const res = await fetch("/api/templates");
  const data = await res.json();
  state.templates = data.templates || [];
  state.defaultTemplateId = data.defaultTemplateId || "cn-guofeng";
  state.templates.forEach((tpl) => ensureFontLoaded(tpl.fontUrl));
  if (isEnUi() && state.activeTemplateId === "cn-guofeng") {
    state.activeTemplateId = pickBestTemplateForLang("en");
  }
  renderTemplatesUI();
}

$("runTemplateSelect").onchange = (e) => applyTemplatePreview(e.target.value, true);
$("runLangSelect").onchange = (e) => { state.activeLanguage = e.target.value; };
$("refreshTemplatesBtn").onclick = loadTemplates;

// AI 模板魔法工作室：灵感胶囊与生成
$("inspireChips").addEventListener("click", (e) => {
  const chip = e.target.closest(".inspire-chip");
  if (!chip) return;
  $("aiTplDesc").value = chip.dataset.desc || "";
  if (chip.dataset.locale) $("aiTplLocale").value = chip.dataset.locale;
  showToast(`已填入灵感「${chip.textContent}」`);
});

$("generateTplBtn").onclick = async () => {
  const description = $("aiTplDesc").value.trim();
  if (!description) return showToast("请先输入想要的信纸风格描述或点击灵感胶囊");
  $("generateTplBtn").disabled = true;
  $("genTplIcon").classList.add("spin");
  $("generateTplHint").textContent = "制作模板 AI 正在调配纸张纹理、墨色与艺术手写体...";
  try {
    const res = await fetch("/api/templates/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description, locale: $("aiTplLocale").value }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "生成失败");
    $("aiTplDesc").value = "";
    await loadTemplates();
    if (data.template?.id) applyTemplatePreview(data.template.id, true);
    showToast(`已生成新模板「${data.template?.name || "自定义信纸"}」，已加入工坊`);
    $("generateTplHint").textContent = `生成成功！「${data.template?.name || "新模板"}」已可直接预览或设为默认。`;
  } catch (err) {
    showToast("生成模板失败：" + err.message);
    $("generateTplHint").textContent = "生成失败：" + err.message;
  } finally {
    $("generateTplBtn").disabled = false;
    $("genTplIcon").classList.remove("spin");
  }
};

function renderHistoryUI() {
  const hWrap = $("historyWrap");
  if (!hWrap) return;
  if (!state.history || !state.history.length) {
    hWrap.innerHTML = `<div class="empty" style="grid-column:1/-1;">${state.historyDbError ? esc(state.historyDbError) : esc(t("history.empty"))}</div>`;
    return;
  }
  hWrap.innerHTML = state.history
    .map(
      (item) => `
      <div class="envelope-card" data-id="${esc(item.id)}">
        <div class="postmark"><span>${esc(item.year)}</span><span>#${esc(item.id)}</span></div>
        <div>
          <div class="row-wrap" style="margin-bottom:8px;">
            <span class="badge b-accent">${esc(item.model)}</span>
            <span class="badge b-muted">${esc(t("letter.charCountZh", { count: item.char_count }))}</span>
          </div>
          <div class="envelope-excerpt">${esc(item.excerpt).replace(/\n+/g, " ")}…</div>
        </div>
        <div class="row-wrap" style="justify-content:space-between;padding-top:10px;border-top:1px dashed var(--border);font-size:12px;color:var(--muted);">
          <span>${esc(fmtShortDate(item.created_at))} · ${esc(fmtTime(item.created_at).split(" ")[1] || "")}</span>
          <span style="color:var(--accent);font-weight:600;">${esc(t("history.openEnvelope"))} →</span>
        </div>
      </div>`
    )
    .join("");
  hWrap.querySelectorAll(".envelope-card").forEach((el) => {
    el.onclick = () => openHistoryLetter(el.dataset.id);
  });
}

// 加载最新信件与复古邮戳信封画廊（Postgres 历史）
async function loadLetters() {
  const res = await fetch("/api/letters");
  const data = await res.json();
  state.defaultPrompt = data.defaultPrompt || "";
  state.defaultPromptZh = data.defaultPromptZh || data.defaultPrompt || "";
  state.defaultPromptEn = data.defaultPromptEn || data.defaultPrompt || "";
  if (data.lettersByLang) {
    state.lettersByLang = data.lettersByLang;
  }
  if (data.defaultModel) $("chatModel").value = data.defaultModel;

  state.latestMarkdown = data.latestMarkdown || "";
  state.latestUpdatedAt = data.localLetter?.updatedAt || null;
  state.history = data.history || [];
  state.historyDbError = data.dbError || null;

  if (!state.viewingHistory) {
    switchLetterLanguage(state.viewingLetterLang || uiLang(), {
      autoTemplate: true,
      animate: false,
    });
  }
  renderHistoryUI();
}

async function openHistoryLetter(id) {
  const res = await fetch("/api/letters/" + encodeURIComponent(id));
  const data = await res.json();
  if (!res.ok || !data.letter) return showToast(t("toast.opFailed", { err: data.error || "" }));
  const r = data.letter;
  state.currentHistoryRecord = r;
  const label = t("letter.sourceArchive", { id: r.id });
  const meta = `${r.model} · ${fmtTime(r.created_at)} · ${formatLengthStat(r.markdown_report)}`;
  showLetter(r.markdown_report, label, meta, true);
  syncLetterLangChips();
  switchTab("letter");
  const histLang = isChineseText(r.markdown_report) ? "zh" : "en";
  applyTemplatePreview(pickBestTemplateForLang(histLang), true);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

$("backLatestBtn").onclick = () => {
  switchLetterLanguage(uiLang(), { autoTemplate: true, animate: true });
};
$("resetPromptBtn").onclick = () => {
  const lang = $("runLangSelect")?.value || uiLang();
  $("promptEditor").value = lang === "en" ? (state.defaultPromptEn || state.defaultPrompt) : (state.defaultPromptZh || state.defaultPrompt);
  showToast(t("drawer.resetPrompt"));
};
$("copyMdBtn").onclick = async () => {
  if (!state.currentMarkdown) return showToast(t("toast.needContent"));
  try {
    await navigator.clipboard.writeText(state.currentMarkdown);
    showToast(t("toast.copied"));
  } catch {
    showToast(t("toast.copyFailed"));
  }
};
$("downloadMdBtn").onclick = () => {
  if (!state.currentMarkdown) return showToast(t("toast.needContent"));
  const fname = state.viewingHistory ? "letter-2026.md" : `letter-2026-${state.viewingLetterLang}.md`;
  const blob = new Blob([state.currentMarkdown], { type: "text/markdown;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fname;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast(t("toast.downloaded", { name: fname }));
};

// 数据源按类勾选器
function renderSourcePicker(sources) {
  const wrap = $("sourcePickerGroups");
  const usable = (sources || []).filter((s) => s.category !== "encrypted");
  if (!usable.length) {
    wrap.textContent = t("drawer.sourcesEmpty");
    return;
  }
  const groupLabels = {
    coding: t("archive.catCoding"),
    chat: t("archive.catChat"),
    import: t("archive.catImport"),
  };
  const groups = { coding: [], chat: [], import: [] };
  for (const s of usable) {
    const cat = groups[s.category] ? s.category : "coding";
    groups[cat].push(s);
  }
  wrap.innerHTML = Object.entries(groups)
    .filter(([, list]) => list.length > 0)
    .map(
      ([cat, list]) => `
      <div class="source-group">
        <div class="source-group-title">${esc(groupLabels[cat] || cat)}</div>
        <div class="source-chips">
          ${list
            .map(
              (s) => `
            <label class="source-chip">
              <input type="checkbox" class="src-check" data-cat="${esc(cat)}" value="${esc(s.name)}" checked />
              <span>${esc(s.name)}</span>
              <span style="color:var(--muted);">(${esc(s.items)})</span>
            </label>`
            )
            .join("")}
        </div>
      </div>`
    )
    .join("");
}

function setSourceFilterMode(mode) {
  document.querySelectorAll(".src-check").forEach((cb) => {
    cb.checked = mode === "all" ? true : cb.dataset.cat === mode;
  });
}
$("pickAllSourcesBtn").onclick = () => setSourceFilterMode("all");
$("pickCodingSourcesBtn").onclick = () => setSourceFilterMode("coding");
$("pickChatSourcesBtn").onclick = () => setSourceFilterMode("chat");
$("pickImportSourcesBtn").onclick = () => setSourceFilterMode("import");

// 同步渲染记忆档案视图（供语言切换即时重绘）
function renderArchiveUI() {
  const corpus = state.corpus;
  const dossier = state.dossier;
  if (!corpus || !corpus.exists) {
    $("archiveStats").innerHTML = "";
    $("monthsWrap").innerHTML = `<div style="color:var(--muted);font-size:13px;">${esc(t("archive.noCorpus"))}</div>`;
    $("sourcesWrap").innerHTML = `<div style="color:var(--muted);font-size:13px;">${esc(t("archive.noCorpus"))}</div>`;
    $("projectsWrap").innerHTML = "";
    renderSourcePicker([]);
    return;
  }

  renderSourcePicker(corpus.sourcesScanned || []);
  const activeMonths = (corpus.monthCounts || []).length;
  const en = isEnUi();
  $("archiveStats").innerHTML = [
    [
      t("archive.kpiSpan"),
      `${corpus.dateRange?.min || "?"}`,
      en ? `to ${corpus.dateRange?.max || "?"} · ${activeMonths} active months` : `至 ${corpus.dateRange?.max || "?"} · 覆盖 ${activeMonths} 个活跃月`,
    ],
    [
      t("archive.kpiSources"),
      `${corpus.totalSourcesExtracted ?? 0}`,
      en ? `${(corpus.sourcesScanned || []).length} total local & imported sources` : `共扫描 ${(corpus.sourcesScanned || []).length} 个本机与导入源`,
    ],
    [
      t("archive.kpiProjects"),
      `${corpus.totalProjects ?? 0}`,
      dossier?.exists
        ? en
          ? `${(dossier.projectCards || []).length} insight cards synthesized`
          : `已建档 ${(dossier.projectCards || []).length} 张深度记忆卡`
        : en
          ? "Ready for dossier synthesis"
          : "等待建档",
    ],
    [
      t("archive.kpiItems"),
      `${corpus.totalItems ?? 0}`,
      en ? "Redacted by 15 local privacy rules" : "已通过 15 项本地隐私正则清洗",
    ],
  ]
    .map(
      ([k, v, sub]) => `
      <div class="bento-kpi">
        <div class="k"><span>${esc(k)}</span></div>
        <div class="v">${esc(v)}</div>
        <div class="sub">${esc(sub)}</div>
      </div>`
    )
    .join("");

  const months = corpus.monthCounts || [];
  const maxM = Math.max(1, ...months.map((m) => m.count));
  const enMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  $("monthsWrap").innerHTML = months.length
    ? `<div class="vchart">${months
        .map((m) => {
          const pct = Math.max(8, Math.round((m.count / maxM) * 100));
          const mNum = parseInt(m.month.replace(/^2026-/, ""), 10);
          const mLabel = en && mNum >= 1 && mNum <= 12 ? enMonths[mNum - 1] : `${m.month.replace(/^2026-/, "")}月`;
          return `
            <div class="vbar-col" title="${esc(m.month)}: ${esc(t("archive.itemCount", { count: m.count }))}">
              <span class="vbar-val">${esc(m.count)}</span>
              <div class="vbar-fill" style="height:${pct}%;"></div>
              <span class="vbar-label">${esc(mLabel)}</span>
            </div>`;
        })
        .join("")}</div>`
    : `<div style="color:var(--muted);font-size:13px;">${esc(t("archive.noCorpus"))}</div>`;

  const catBadge = (c) => {
    const m = {
      coding: [t("archive.catCoding"), "b-muted"],
      chat: [t("archive.catChat"), "b-accent"],
      import: [t("archive.catImport"), "b-ok"],
      encrypted: [t("archive.catEncrypted"), "b-warn"],
    };
    const [txt, cls] = m[c] || [c || "-", "b-muted"];
    return `<span class="badge ${cls}">${esc(txt)}</span>`;
  };
  const stBadge = (st, note) => {
    if (st === "extracted") return `<span class="badge b-ok">${esc(t("archive.statusExtracted"))}</span>`;
    if (st === "encrypted" && String(note || "").includes("手动导入")) {
      return `<span class="badge b-ok">${esc(t("archive.statusSupplemented"))}</span>`;
    }
    if (st === "encrypted") return `<span class="badge b-warn">${esc(t("archive.statusEncrypted"))}</span>`;
    return `<span class="badge b-muted">${esc(t("archive.statusEmpty"))}</span>`;
  };
  $("sourcesWrap").innerHTML =
    `<table><thead><tr><th>${esc(t("archive.colSource"))}</th><th>${esc(t("archive.colCategory"))}</th><th>${esc(t("archive.colStatus"))}</th><th>${esc(t("archive.colSessions"))}</th><th>${esc(t("archive.colItems"))}</th><th>${esc(t("archive.colRange"))}</th><th>${esc(t("archive.colNote"))}</th></tr></thead><tbody>` +
    (corpus.sourcesScanned || [])
      .map(
        (s) =>
          `<tr><td><strong>${esc(s.name)}</strong></td><td>${catBadge(s.category)}</td><td>${stBadge(s.status, s.note)}</td><td>${esc(s.sessions)}</td><td>${esc(s.items)}</td><td style="white-space:nowrap;">${esc(s.minDate || "-")} ~ ${esc(s.maxDate || "-")}</td><td style="color:var(--muted);">${esc(s.note)}</td></tr>`
      )
      .join("") +
    `</tbody></table>`;

  if (dossier?.exists) {
    $("dossierMetaLine").textContent = en
      ? `Mapper: ${dossier.mapModel || "-"} · ${fmtTime(dossier.generatedAt)} · ${(dossier.projectCards || []).length} project cards · ${(dossier.monthCards || []).length} monthly cards`
      : `建档模型：${dossier.mapModel || "-"} · 生成于 ${fmtTime(dossier.generatedAt)} · 共 ${(dossier.projectCards || []).length} 张项目卡与 ${(dossier.monthCards || []).length} 张月度卡`;
    if (dossier.coverage?.blindSpotsNote) {
      $("blindSpotsBanner").style.display = "block";
      $("blindSpotsBanner").textContent = t("archive.blindSpotsPrefix") + dossier.coverage.blindSpotsNote;
    } else {
      $("blindSpotsBanner").style.display = "none";
    }
  } else {
    $("blindSpotsBanner").style.display = "none";
  }

  renderProjectCards($("projectSearch").value.trim());
}

// 杂志级记忆档案（Bento KPI + 2026 年度灵魂画像 + 垂直柱状图 + 项目记忆卡 + 分组数据源表）
async function loadArchive() {
  const [cRes, dRes, pRes] = await Promise.all([
    fetch("/api/review/corpus"),
    fetch("/api/review/dossier"),
    fetch("/api/review/portrait"),
  ]);
  state.corpus = await cRes.json();
  state.dossier = await dRes.json();
  const pData = await pRes.json();
  state.portrait = pData.exists ? pData.portrait : null;
  renderArchiveUI();
  renderPortraitUI();
}

// 融合 Dossier 项目记忆卡与 Corpus 项目碎片为 2 列高颜值展开卡片
function renderProjectCards(keyword) {
  const kw = (keyword || "").toLowerCase();
  const corpusProjects = state.corpus?.projects || [];
  const cardMap = new Map();
  for (const c of state.dossier?.projectCards || []) {
    if (c?.project) cardMap.set(String(c.project).toLowerCase(), c);
  }

  const merged = corpusProjects.map((p) => ({
    project: p.project,
    itemCount: p.itemCount,
    dateRange: `${p.dateRange?.min || "?"} ~ ${p.dateRange?.max || "?"}`,
    sampleItems: p.sampleItems || [],
    card: cardMap.get(String(p.project).toLowerCase()) || null,
  }));

  const filtered = merged.filter((m) => {
    if (!kw) return true;
    const hay = `${m.project} ${m.card?.whatBuilt || ""} ${m.card?.hardProblems || ""} ${m.card?.personalityAndObsession || ""}`.toLowerCase();
    return hay.includes(kw);
  });

  const wrap = $("projectsWrap");
  if (!filtered.length) {
    wrap.innerHTML = `<div style="color:var(--muted);font-size:13px;grid-column:1/-1;">${esc(t("archive.noMatchProjects"))}</div>`;
    return;
  }

  const collapseLabel = isEnUi() ? "Collapse ↑" : "收起详情 ↑";
  const expandLabel = `${t("archive.expandDetail")} ↓`;

  wrap.innerHTML = filtered
    .map((m, idx) => {
      const summary = m.card?.whatBuilt || m.sampleItems[0]?.text || "-";
      const notable = Array.isArray(m.card?.notableMoments) ? m.card.notableMoments : [];
      return `
        <div class="proj-card" data-idx="${idx}">
          <div class="proj-card-head">
            <div>
              <strong style="font-size:14.5px;">${esc(m.project)}</strong>
              <div style="font-size:11.5px;color:var(--muted);margin-top:2px;">${esc(m.dateRange)}</div>
            </div>
            <span class="badge ${m.card ? "b-accent" : "b-muted"}">${esc(t("archive.itemCount", { count: m.itemCount }))}</span>
          </div>
          <div class="proj-card-summary">${esc(summary)}</div>
          <div class="proj-card-extra">
            ${m.card?.hardProblems ? `<div style="margin-bottom:6px;"><strong>${esc(t("archive.hardProblems"))}：</strong>${esc(m.card.hardProblems)}</div>` : ""}
            ${m.card?.personalityAndObsession ? `<div style="margin-bottom:6px;"><strong>${esc(t("archive.characterTraits"))}：</strong>${esc(m.card.personalityAndObsession)}</div>` : ""}
            ${notable.length ? `<div style="margin-bottom:6px;"><strong>${esc(t("archive.highlights"))}：</strong>${notable.map((n) => esc(n)).join(" · ")}</div>` : ""}
            ${m.sampleItems.length ? `<div style="margin-top:8px;"><strong>${esc(t("archive.samplePrompts"))}：</strong><ul style="margin:4px 0 0;padding-left:18px;">${m.sampleItems.map((it) => `<li><span style="color:var(--muted);">[${esc(it.date || "?")}]</span> ${esc(it.text)}</li>`).join("")}</ul></div>` : ""}
          </div>
          <div style="margin-top:auto;">
            <button class="btn btn-sm btn-ghost proj-toggle-btn" type="button" style="padding-left:0;color:var(--accent);">${esc(expandLabel)}</button>
          </div>
        </div>`;
    })
    .join("");

  wrap.querySelectorAll(".proj-toggle-btn").forEach((btn) => {
    btn.onclick = () => {
      const card = btn.closest(".proj-card");
      const open = card.classList.toggle("expanded");
      btn.textContent = open ? collapseLabel : expandLabel;
    };
  });
}

$("projectSearch").oninput = (e) => renderProjectCards(e.target.value.trim());
$("refreshArchiveBtn").onclick = loadArchive;
$("refreshHistoryBtn").onclick = loadLetters;

// 向导式手动导入（品牌色标 + 折叠预览 + 一键复制 ✓ + 拖拽上传）
const GUIDE_COLORS = {
  doubao: "#2d64b3",
  workbuddy: "#2c7a5b",
  chatgpt: "#10826b",
  claude: "#c2633b",
  gemini: "#4b5cc4",
  kimi: "#b8791f",
  hark: "#7851a9",
};

function renderImportsUI() {
  const en = isEnUi();
  const fillLabel = en ? "Fill Form" : "填入下方";
  $("importGuidesGrid").innerHTML = (state.guides || [])
    .map((g, idx) => {
      const color = GUIDE_COLORS[g.id] || "#a8422b";
      const title = (en && g.titleEn) || g.name;
      const badge = (en && g.badgeEn) || g.badge;
      const tip = (en && g.hintEn) || g.exportTip;
      const prompt = (en && g.promptEn) || g.prompt;
      return `
        <div class="guide-card" style="--guide-color:${esc(color)};">
          <div>
            <div class="row-wrap" style="justify-content:space-between;margin-bottom:6px;">
              <strong style="font-size:13.5px;">${esc(title)}</strong>
              <span class="badge b-muted">${esc(badge)}</span>
            </div>
            <div style="font-size:12px;color:var(--muted);">${esc(tip)}</div>
            <details style="margin-top:8px;">
              <summary style="cursor:pointer;font-size:11.5px;color:var(--accent);">${esc(t("imports.previewPrompt"))}</summary>
              <div class="guide-preview">${esc(prompt)}</div>
            </details>
          </div>
          <div class="row-wrap">
            <button class="btn btn-sm btn-primary copy-guide-btn" type="button" data-idx="${idx}">${esc(t("imports.copyPrompt"))}</button>
            <button class="btn btn-sm fill-guide-btn" type="button" data-idx="${idx}">${esc(fillLabel)}</button>
          </div>
        </div>`;
    })
    .join("");

  $("importGuidesGrid").querySelectorAll(".copy-guide-btn").forEach((b) => {
    b.onclick = async () => {
      const g = state.guides[Number(b.dataset.idx)];
      if (!g) return;
      const prompt = (isEnUi() && g.promptEn) || g.prompt;
      try {
        await navigator.clipboard.writeText(prompt);
        const old = b.textContent;
        b.textContent = t("imports.copied");
        setTimeout(() => { b.textContent = old; }, 2000);
        showToast(t("toast.copied"));
      } catch {
        showToast(t("toast.copyFailed"));
      }
    };
  });
  $("importGuidesGrid").querySelectorAll(".fill-guide-btn").forEach((b) => {
    b.onclick = () => {
      const g = state.guides[Number(b.dataset.idx)];
      if (!g) return;
      $("importSourceLabel").value = g.sourceLabel;
      $("importFilename").value = g.suggestedFilename;
      showToast(isEnUi() ? `Selected ${g.sourceLabel}` : `已切换导入目标为 ${g.sourceLabel}`);
    };
  });

  const wrap = $("importsListWrap");
  if (!state.imports.length) {
    wrap.innerHTML = `<div style="color:var(--muted);font-size:13px;">${esc(t("imports.emptyList"))}</div>`;
  } else {
    const hFile = en ? "File & Excerpt" : "文件名与内容摘录";
    const hSrc = t("imports.sourceLabel");
    const hSize = en ? "Size / Lines" : "体积 / 行数";
    const hTime = en ? "Uploaded" : "上传时间";
    const hAct = en ? "Action" : "操作";
    wrap.innerHTML =
      `<table><thead><tr><th>${esc(hFile)}</th><th>${esc(hSrc)}</th><th>${esc(hSize)}</th><th>${esc(hTime)}</th><th>${esc(hAct)}</th></tr></thead><tbody>` +
      state.imports
        .map(
          (f) =>
            `<tr><td><strong>${esc(f.filename)}</strong><div style="font-size:11.5px;color:var(--muted);margin-top:2px;">${esc(f.previewText)}</div></td><td><span class="badge b-ok">${esc(f.sourceLabel)}</span></td><td style="white-space:nowrap;">${esc(fmtBytes(f.sizeBytes))} · ${esc(t("imports.entriesCount", { count: f.previewCount }))}</td><td style="font-size:12px;color:var(--muted);white-space:nowrap;">${esc(fmtTime(f.uploadedAt))}</td><td><button class="btn btn-sm btn-danger del-import-btn" type="button" data-file="${esc(f.filename)}">${esc(t("imports.delete"))}</button></td></tr>`
        )
        .join("") +
      `</tbody></table>`;
    wrap.querySelectorAll(".del-import-btn").forEach((b) => {
      b.onclick = async () => {
        const r = await fetch("/api/imports/" + encodeURIComponent(b.dataset.file), { method: "DELETE" });
        const d = await r.json();
        if (!r.ok) return showToast(t("toast.opFailed", { err: d.error || "" }));
        showToast(t("toast.importDeleted", { name: b.dataset.file }));
        loadImports();
      };
    });
  }
}

async function loadImports() {
  const res = await fetch("/api/imports");
  const data = await res.json();
  state.imports = data.files || [];
  state.guides = data.guides || [];
  renderImportsUI();
}

function handlePickedImportFile(file) {
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) return showToast("文件超过 5MB 上限");
  const reader = new FileReader();
  reader.onload = () => {
    $("importFilename").value = file.name;
    $("importContent").value = String(reader.result || "");
    if (file.name.includes("__")) $("importSourceLabel").value = file.name.split("__")[0];
    showToast(`已载入 ${file.name}，点击「保存到导入目录」即可提交`);
  };
  reader.readAsText(file, "utf-8");
}

$("importDropzone").onclick = () => $("importFileInput").click();
$("importFileInput").onchange = (e) => handlePickedImportFile(e.target.files?.[0]);
$("importDropzone").ondragover = (e) => { e.preventDefault(); $("importDropzone").classList.add("drag"); };
$("importDropzone").ondragleave = () => $("importDropzone").classList.remove("drag");
$("importDropzone").ondrop = (e) => {
  e.preventDefault();
  $("importDropzone").classList.remove("drag");
  handlePickedImportFile(e.dataTransfer?.files?.[0]);
};

$("saveImportBtn").onclick = async () => {
  const filename = $("importFilename").value.trim();
  const content = $("importContent").value;
  const sourceLabel = $("importSourceLabel").value.trim();
  const project = $("importProject").value.trim();
  if (!filename || !content.trim()) return showToast("请填写文件名并上传或粘贴文件内容");
  $("saveImportBtn").disabled = true;
  try {
    const res = await fetch("/api/imports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename, content, sourceLabel, project }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "保存失败");
    $("importContent").value = "";
    showToast(`已保存 ${data.file.filename}！去重新扫描即可并入长信`);
    loadImports();
  } catch (err) {
    showToast("导入失败：" + err.message);
  } finally {
    $("saveImportBtn").disabled = false;
  }
};
$("refreshImportsBtn").onclick = loadImports;

// 设置页：四角色多 Provider 配置 + 厂商快捷预设 + 本机零配置 CLI 探测
function getRoleDefs() {
  const en = isEnUi();
  return [
    { key: "writer", title: t("settings.roleWriter"), badge: en ? "Letter" : "年度长信", hint: t("settings.roleWriterDesc") },
    { key: "mapper", title: t("settings.roleMapper"), badge: en ? "Map Cards" : "并发 Map", hint: t("settings.roleMapperDesc") },
    { key: "template", title: t("settings.roleTemplate"), badge: en ? "Stationery" : "信纸设计", hint: t("settings.roleTemplateDesc") },
    { key: "image", title: t("settings.roleIllustrator"), badge: en ? "Artwork" : "专属配图", hint: t("settings.roleIllustratorDesc") },
  ];
}

const VENDOR_PRESETS = {
  neon: { label: "Neon AI Gateway（默认）", labelEn: "Neon AI Gateway (Default)", provider: "neon", baseUrl: "", model: { writer: "gemini-4-neon", mapper: "gemini-3-5-flash", template: "gemini-3-5-flash", image: "gemini-3-1-flash-image" } },
  "local-cli": { label: "本机已登录 CLI（零配置免 Key）", labelEn: "Signed-In Local CLI (Zero Key)", provider: "local-cli", baseUrl: "", model: { writer: "claude", mapper: "gemini", template: "gemini", image: "" } },
  doubao: { label: "火山方舟 / 豆包 API", labelEn: "Volcengine Ark / Doubao API", provider: "custom", baseUrl: "https://ark.cn-beijing.volces.com/api/v3", model: { writer: "doubao-seed-1-6-250615", mapper: "doubao-seed-1-6-flash-250715", template: "doubao-seed-1-6-flash-250715", image: "doubao-seedream-3-0-t2i-250415" } },
  deepseek: { label: "DeepSeek 官方 API", labelEn: "DeepSeek Official API", provider: "custom", baseUrl: "https://api.deepseek.com/v1", model: { writer: "deepseek-chat", mapper: "deepseek-chat", template: "deepseek-chat", image: "" } },
  openai: { label: "OpenAI 官方", labelEn: "OpenAI Official", provider: "openai", baseUrl: "https://api.openai.com/v1", model: { writer: "gpt-4o", mapper: "gpt-4o-mini", template: "gpt-4o-mini", image: "gpt-image-1" } },
  anthropic: { label: "Anthropic 官方", labelEn: "Anthropic Official", provider: "anthropic", baseUrl: "https://api.anthropic.com", model: { writer: "claude-sonnet-4-6", mapper: "claude-haiku-4-5", template: "claude-haiku-4-5", image: "" } },
};

function renderLocalClisUI() {
  const bar = $("localClisBar");
  if (!bar) return;
  const avail = (state.localClis || []).filter((c) => c.available);
  if (!avail.length) {
    bar.innerHTML = `<span class="badge b-muted">${esc(t("settings.clisNone"))}</span>`;
    return;
  }
  bar.innerHTML =
    `<strong style="font-size:12px;">${esc(t("settings.clisDetected"))}</strong>` +
    avail.map((c) => `<span class="badge b-ok" title="${esc(c.hint || "")}">${esc(c.name)} (${esc(c.id)})</span>`).join("");
}

async function loadLocalClis() {
  const bar = $("localClisBar");
  if (!bar) return;
  try {
    const res = await fetch("/api/settings/local-clis");
    const data = await res.json();
    state.localClis = data.clis || [];
    renderLocalClisUI();
  } catch {
    bar.textContent = t("settings.clisNone");
  }
}

function renderSettingsUI() {
  const st = state.settings;
  if (!st) return;
  const en = isEnUi();
  $("settingDefaultTemplate").value = st.defaultTemplateId || "cn-guofeng";
  $("settingDefaultLang").value = st.defaultLanguage || "zh";
  $("settingFallbackModel").value = st.fallbackModel || "gemini-3-5-flash";
  if ($("settingFirstTokenTimeout")) {
    $("settingFirstTokenTimeout").value = String(st.firstTokenTimeoutSec || 300);
  }
  if ($("settingEnableIllustrations")) $("settingEnableIllustrations").checked = st.enableIllustrations !== false;
  if ($("runIllustCheck")) $("runIllustCheck").checked = st.enableIllustrations !== false;

  const presetLabel = en ? "Quick Vendor Preset (auto-fills URL & model)" : "一键厂商预设（自动填充地址与推荐模型）";
  const presetPh = en ? "Choose a preset to fill..." : "选择预设快速填充...";
  const urlPh = en ? "e.g., https://api.openai.com/v1" : "例如 https://api.openai.com/v1";
  const keyKeepPh = en ? "Leave blank to keep saved key" : "留空保持现有密钥不变";
  const keyNewPh = en ? "Enter new API Key" : "填入新 API Key";

  $("rolesConfigGrid").innerHTML = getRoleDefs().map(({ key, title, badge, hint }) => {
    const cfg = st[key] || { provider: "neon", baseUrl: "", model: "", hasApiKey: false, maskedApiKey: "" };
    const isImg = key === "image";
    const isWriter = key === "writer";
    const urlLabel = isWriter ? t("settings.relayUrlLabel") : t("settings.baseUrlLabel");
    const keyLabel = isWriter ? t("settings.relayKeyLabel") : t("settings.apiKeyLabel");
    const testLabel = isWriter ? t("settings.relayTestBtn") : t("settings.testConn");
    const presetOpts = Object.entries(VENDOR_PRESETS)
      .filter(([pk]) => !isImg || (pk !== "local-cli" && pk !== "deepseek" && pk !== "anthropic"))
      .map(([pk, pv]) => `<option value="${pk}">${esc(en ? pv.labelEn : pv.label)}</option>`)
      .join("");
    return `
      <div class="role-card" data-role="${key}">
        <div class="row-wrap" style="justify-content:space-between;">
          <strong style="font-size:14.5px;">${esc(title)}</strong>
          <span class="badge b-accent">${esc(badge)}</span>
        </div>
        <div style="font-size:11.5px;color:var(--muted);min-height:32px;">${esc(hint)}</div>
        <div>
          <label>${esc(presetLabel)}</label>
          <select class="r-preset">
            <option value="">${esc(presetPh)}</option>
            ${presetOpts}
          </select>
        </div>
        <div class="grid-2" style="gap:8px;">
          <div>
            <label>${esc(t("settings.providerLabel"))}</label>
            <select class="r-provider">
              <option value="neon" ${cfg.provider === "neon" ? "selected" : ""}>Neon AI Gateway</option>
              ${isImg ? "" : `<option value="local-cli" ${cfg.provider === "local-cli" ? "selected" : ""}>${en ? "Local Signed-In CLI" : "本机已登录 CLI"}</option>`}
              <option value="openai" ${cfg.provider === "openai" ? "selected" : ""}>${en ? "OpenAI Official" : "OpenAI 官方"}</option>
              ${isImg ? "" : `<option value="anthropic" ${cfg.provider === "anthropic" ? "selected" : ""}>${en ? "Anthropic Official" : "Anthropic 官方"}</option>`}
              <option value="custom" ${cfg.provider === "custom" ? "selected" : ""}>${en ? "Compatible Proxy" : "第三方兼容中转"}</option>
            </select>
          </div>
          <div>
            <label>${esc(t("settings.modelLabel"))}</label>
            <input class="r-model" value="${esc(cfg.model)}" placeholder="${isImg ? "gemini-3-1-flash-image / gpt-image-1" : "gemini-4-neon / claude"}" />
          </div>
        </div>
        <div>
          <label>${esc(urlLabel)}</label>
          <input class="r-url" value="${esc(cfg.baseUrl || "")}" placeholder="${esc(isWriter ? t("settings.relayUrlExample") : urlPh)}" />
        </div>
        <div>
          <label style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <span>${esc(keyLabel)}</span>
            ${cfg.hasApiKey ? `<span class="badge b-ok">${esc(t("settings.keyConfigured", { masked: cfg.maskedApiKey }))}</span>` : `<span class="badge b-muted">${esc(t("settings.keyUnset"))}</span>`}
          </label>
          <input type="password" class="r-key" placeholder="${esc(cfg.hasApiKey ? keyKeepPh : keyNewPh)}" autocomplete="off" />
        </div>
        <div class="row-wrap" style="justify-content:space-between;margin-top:2px;">
          <div class="row-wrap" style="gap:6px;">
            ${isWriter ? `<button class="btn btn-sm r-fetch-models" type="button">${esc(t("settings.relayFetchBtn"))}</button>` : ""}
            <button class="btn btn-sm test-role-btn" type="button">${esc(testLabel)}</button>
          </div>
          ${cfg.hasApiKey ? `<label style="margin:0;display:inline-flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" class="r-clear-key" style="width:auto;" /> ${esc(t("settings.clearKey"))}</label>` : ""}
        </div>
        <div class="r-test-msg" style="font-size:12px;min-height:18px;"></div>
        ${isWriter ? `<div class="r-model-picker" hidden>
          <label class="r-model-search-label" for="relay-model-search-${key}">${esc(t("settings.relaySearchLabel"))}</label>
          <div class="r-model-controls">
            <input type="search" id="relay-model-search-${key}" class="r-model-search" placeholder="${esc(t("settings.relaySearchPlaceholder"))}" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="relay-model-options-${key}" />
            <span class="r-model-count" aria-live="polite"></span>
          </div>
          <div class="r-model-options" id="relay-model-options-${key}" role="listbox" aria-label="${esc(t("settings.relayModelsAria"))}" hidden></div>
          <div class="r-model-empty" role="status" hidden>${esc(t("settings.relayNoMatch"))}</div>
        </div>` : ""}
      </div>`;
  }).join("");

  $("rolesConfigGrid").querySelectorAll(".r-preset").forEach((sel) => {
    sel.onchange = () => {
      const preset = VENDOR_PRESETS[sel.value];
      if (!preset) return;
      const card = sel.closest(".role-card");
      const role = card.dataset.role;
      card.querySelector(".r-provider").value = preset.provider;
      card.querySelector(".r-url").value = preset.baseUrl;
      if (preset.model[role]) card.querySelector(".r-model").value = preset.model[role];
      showToast(isEnUi() ? `Applied preset: ${preset.labelEn}` : `已填入「${preset.label}」推荐配置，记得点击保存`);
    };
  });

  $("rolesConfigGrid").querySelectorAll(".test-role-btn").forEach((btn) => {
    btn.onclick = async () => {
      const card = btn.closest(".role-card");
      const role = card.dataset.role;
      const msgEl = card.querySelector(".r-test-msg");
      btn.disabled = true;
      msgEl.innerHTML = `<span class="badge b-muted">${esc(t("settings.testingConn"))}</span>`;
      try {
        const r = await fetch("/api/settings/test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role, config: collectRoleCard(card) }),
        });
        const d = await r.json();
        if (d.ok) {
          msgEl.innerHTML = `<span class="badge b-ok">${esc(t("settings.connOk", { ms: d.latencyMs }))}</span> <span style="color:var(--muted);">${esc(String(d.reply || "").slice(0, 36))}</span>`;
        } else {
          msgEl.innerHTML = `<span class="badge b-warn">${esc(t("settings.connFail", { err: d.error || "Unknown" }))}</span>`;
        }
      } catch (err) {
        msgEl.innerHTML = `<span style="color:var(--danger);">${esc(t("settings.connFail", { err: err.message }))}</span>`;
      } finally {
        btn.disabled = false;
      }
    };
  });

  // 写作 AI：连通性测试 / 获取全部模型拉取中转站模型列表，在可搜索下拉中选中后回填「模型 ID」并自动切到第三方兼容中转。
  const relay = window.RelayModels;
  if (relay) {
    const writerCard = $("rolesConfigGrid").querySelector('.role-card[data-role="writer"]');
    if (writerCard) {
      relay.createBindings({
        fetchImpl: (url, options) => fetch(url, options),
        t,
        showToast,
        document,
      })(writerCard);
    }
  }
}

async function loadSettings() {
  loadLocalClis();
  const res = await fetch("/api/settings");
  state.settings = await res.json();
  renderSettingsUI();
}

function collectRoleCard(card) {
  const obj = {
    provider: card.querySelector(".r-provider").value,
    model: card.querySelector(".r-model").value.trim(),
    baseUrl: card.querySelector(".r-url").value.trim(),
  };
  const keyVal = card.querySelector(".r-key").value.trim();
  const clearEl = card.querySelector(".r-clear-key");
  if (clearEl && clearEl.checked) obj.clearApiKey = true;
  else if (keyVal) obj.apiKey = keyVal;
  return obj;
}

$("saveSettingsBtn").onclick = async () => {
  const patch = {
    defaultTemplateId: $("settingDefaultTemplate").value,
    defaultLanguage: $("settingDefaultLang").value,
    fallbackModel: $("settingFallbackModel").value.trim(),
    firstTokenTimeoutSec: $("settingFirstTokenTimeout")
      ? Number($("settingFirstTokenTimeout").value) || undefined
      : undefined,
    enableIllustrations: $("settingEnableIllustrations")
      ? $("settingEnableIllustrations").checked
      : true,
  };
  document.querySelectorAll(".role-card").forEach((card) => {
    patch[card.dataset.role] = collectRoleCard(card);
  });
  $("saveSettingsBtn").disabled = true;
  try {
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "保存失败");
    showToast("设置已安全保存（密钥已按 0600 本地加密权限保护）");
    await Promise.all([loadSettings(), loadTemplates()]);
  } catch (err) {
    showToast("保存失败：" + err.message);
  } finally {
    $("saveSettingsBtn").disabled = false;
  }
};

// 5 阶段进度条更新与轮询
const STAGE_ORDER = ["extract", "map_projects", "map_months", "reduce", "export"];
function updateProgressSteps(stage, running) {
  const mapIdx = {
    starting: 0,
    extract: 0,
    map: 1,
    map_projects: 1,
    map_months: 2,
    map_done: 3,
    reduce: 3,
    reduce_fallback: 3,
    export: 4,
    save: 4,
    done: 5,
  };
  const cur = mapIdx[stage] ?? -1;
  $("progressSteps").querySelectorAll(".step-node").forEach((node) => {
    const idx = STAGE_ORDER.indexOf(node.dataset.step);
    node.classList.remove("done", "active");
    if (cur >= 5 || (cur > idx && cur >= 0)) node.classList.add("done");
    else if (running && cur === idx) node.classList.add("active");
  });
}

function renderStatusUI(st) {
  if (!st) return;
  const stageKey = `stage.${st.stage}`;
  const label = st.stage === "idle" ? t("app.statusReady") : (I18N && I18N.t(stageKey) !== stageKey ? t(stageKey) : st.stage);
  $("navStatus").textContent = label;
  $("navStatusPill").classList.toggle("running", Boolean(st.running));
  $("runReviewBtn").disabled = Boolean(st.running);

  if (st.running || st.stage === "done" || st.stage === "error") {
    $("progressBox").style.display = "block";
    updateProgressSteps(st.stage, Boolean(st.running));
    $("progressStageText").textContent = st.running
      ? `${t("app.statusRunning")} · ${label}`
      : st.error
        ? t("stage.error")
        : t("stage.done");
    $("progressDetailText").textContent = st.error || st.detail || "";
    if (st.startedAt) {
      const end = st.finishedAt ? new Date(st.finishedAt).getTime() : Date.now();
      const sec = Math.max(0, Math.round((end - new Date(st.startedAt).getTime()) / 1000));
      $("progressElapsed").textContent = t("progress.elapsed", { sec });
    }
    $("progressLogs").innerHTML = (st.logs || [])
      .slice(-12)
      .map((l) => {
        const lk = `stage.${l.stage}`;
        const lName = I18N && I18N.t(lk) !== lk ? t(lk) : l.stage;
        return `<div>[${esc(lName)}] ${esc(l.detail)}</div>`;
      })
      .join("");
  }
}

async function pollStatus() {
  const res = await fetch("/api/review/status");
  const st = await res.json();
  state.lastStatus = st;
  renderStatusUI(st);

  if (st.running) {
    state.wasRunning = true;
    if (!state.pollTimer) state.pollTimer = setInterval(pollStatus, 1800);
  } else {
    if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; }
    if (state.wasRunning) {
      state.wasRunning = false;
      if (!st.error) {
        showToast(t("toast.reviewDone"));
        state.viewingHistory = false;
        await Promise.all([loadLetters(), loadArchive()]);
        applyTemplatePreview(state.activeTemplateId, true);
      } else {
        showToast(t("toast.opFailed", { err: st.error }));
      }
    }
  }
}

$("runReviewBtn").onclick = async () => {
  const model = $("runModelOverride").value.trim() || undefined;
  const customPrompt = $("promptEditor").value.trim() || undefined;
  const skipExtract = !$("rescanCheck").checked;
  const enableIllustrations = $("runIllustCheck") ? $("runIllustCheck").checked : true;
  const templateId = $("runTemplateSelect").value || state.activeTemplateId;
  const language = $("runLangSelect").value || "zh";

  const checkboxes = Array.from(document.querySelectorAll(".src-check"));
  let selectedSources;
  if (checkboxes.length > 0) {
    const checked = checkboxes.filter((c) => c.checked).map((c) => c.value);
    if (!checked.length && !skipExtract) return showToast("请至少勾选一个扫描数据源");
    if (checked.length < checkboxes.length) selectedSources = checked;
  }

  $("runReviewBtn").disabled = true;
  try {
    const res = await fetch("/api/review/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, customPrompt, skipExtract, enableIllustrations, templateId, language, selectedSources }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "启动失败");
      $("runReviewBtn").disabled = false;
      return;
    }
    showToast("已启动后台写信任务，实时更新进度中...");
    state.wasRunning = true;
    pollStatus();
  } catch (err) {
    showToast("请求失败：" + err.message);
    $("runReviewBtn").disabled = false;
  }
};

// 一键为当前长信绘制并嵌入专属插图
if ($("illustrateBtn")) {
  $("illustrateBtn").onclick = async () => {
    if (!state.currentMarkdown) return showToast("当前没有可配图的长信");
    const btn = $("illustrateBtn");
    const oldHtml = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = "绘图中...";
    showToast("正在调用插画生图 AI 绘制 2 张专属插图，约需 15～40 秒...");
    try {
      const res = await fetch("/api/images/illustrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          markdown: state.currentMarkdown,
          templateId: state.activeTemplateId,
          maxImages: 2,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "生图失败");
      state.latestMarkdown = data.markdown;
      showLetter(
        data.markdown,
        "最新本地信件（已配图）",
        `已嵌入 ${(data.images || []).length} 张专属插图 · ${data.imageModel || ""}`,
        false
      );
      applyTemplatePreview(state.activeTemplateId, true);
      showToast(`已成功绘制并嵌入 ${(data.images || []).length} 张专属插画！`);
    } catch (err) {
      showToast("配图失败：" + err.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = oldHtml;
    }
  };
}

// 无 API 零门槛借豆包 / WorkBuddy 免费写信
if ($("exportPackBtn")) {
  $("exportPackBtn").onclick = async () => {
    try {
      const res = await fetch("/api/review/export-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: $("runLangSelect").value || "zh",
          customPrompt: $("promptEditor").value.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "导出失败");
      await navigator.clipboard.writeText(data.prompt);
      $("exportPackHint").textContent = `已复制完整写信包（约 ${data.charCount} 字符，含 ${data.totalProjects} 个项目），去粘贴给豆包 / WorkBuddy 吧！`;
      showToast("已复制完整写信包，直接粘贴给豆包/WorkBuddy 即可");
    } catch (err) {
      showToast("导出失败：" + err.message);
    }
  };
}

if ($("importExtLetterBtn")) {
  $("importExtLetterBtn").onclick = async () => {
    const markdown = $("extLetterInput").value.trim();
    const source = $("extLetterSource").value.trim() || "豆包";
    if (markdown.length < 20) return showToast("请先粘贴至少 20 字的长信正文");
    try {
      const res = await fetch("/api/letters/import-external", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markdown, source, templateId: state.activeTemplateId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "导入失败");
      state.latestMarkdown = data.markdown;
      showLetter(data.markdown, `最新本地信件（来自 ${source}）`, `约 ${data.charCount} 字`, false);
      applyTemplatePreview(state.activeTemplateId, true);
      $("extLetterInput").value = "";
      $("consoleDrawer").classList.remove("open");
      showToast(`已导入来自「${source}」的长信并套用信纸排版！`);
    } catch (err) {
      showToast("导入失败：" + err.message);
    }
  };
}

// 开发者调试面板展开/收起文案同步切换
if ($("devPanel") && $("devPanelBadge")) {
  $("devPanel").addEventListener("toggle", () => {
    $("devPanelBadge").textContent = $("devPanel").open
      ? (isEnUi() ? "Collapse" : "收起调试")
      : t("settings.devBadge");
  });
}

// 保留开发者调试面板（/api/chat, /health, /api/logs）
$("chatSendBtn").onclick = async () => {
  $("chatSendBtn").disabled = true;
  $("chatOut").textContent = "调用中...";
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: $("chatModel").value.trim(), prompt: $("chatPrompt").value.trim() }),
    });
    $("chatOut").textContent = JSON.stringify(await res.json(), null, 2);
    loadLogs();
  } catch (e) {
    $("chatOut").textContent = "请求失败: " + e.message;
  } finally {
    $("chatSendBtn").disabled = false;
  }
};
$("checkHealthBtn").onclick = async () => {
  const res = await fetch("/health");
  $("chatOut").textContent = JSON.stringify(await res.json(), null, 2);
};
async function loadLogs() {
  const res = await fetch("/api/logs");
  const data = await res.json();
  if (!res.ok) { $("logsWrap").textContent = data.error || "无法加载日志"; return; }
  const logs = data.logs || [];
  $("logsWrap").innerHTML = logs.length
    ? logs
        .map(
          (l) =>
            `<div style="border-bottom:1px solid #eee5d6;padding:6px 0;"><strong>${esc(l.model)}</strong> <span>${esc(fmtTime(l.created_at))}</span><div>问：${esc(l.prompt).slice(0, 120)}</div><div>答：${esc(l.response).slice(0, 180)}</div></div>`
        )
        .join("")
    : "暂无调用记录";
}
$("refreshLogsBtn").onclick = loadLogs;

// Tab 6：Skill / MCP 零门槛集成中心逻辑
let integrationsData = null;
let activeMcpConfigKey = "desktopJson";

function renderMcpConfigBox() {
  const codeEl = $("mcpConfigCode");
  if (!codeEl) return;
  if (!integrationsData?.mcpConfigs) {
    codeEl.textContent = "暂未获取到 MCP 配置，请刷新重试。";
    return;
  }
  codeEl.textContent = integrationsData.mcpConfigs[activeMcpConfigKey] || "";
}

function renderSkillTargets(targets) {
  const grid = $("skillTargetsGrid");
  if (!grid) return;
  const en = isEnUi();
  const list = Array.isArray(targets) ? targets : [];
  if (!list.length) {
    grid.innerHTML = `<div style="color:var(--muted);font-size:13px;">${esc(t("integrations.detecting"))}</div>`;
    return;
  }
  grid.innerHTML = list
    .map((item) => {
      const name = (en && item.nameEn) || item.name;
      const desc = (en && item.descriptionEn) || item.hint || "";
      const badge = item.installed
        ? `<span class="badge b-ok">${esc(t("integrations.statusInstalled"))}</span>`
        : item.dirExists
          ? `<span class="badge b-accent">${esc(t("integrations.statusNotInstalled"))}</span>`
          : `<span class="badge b-muted">${esc(t("integrations.statusDirMissing"))}</span>`;
      const actionBtn = item.installed
        ? `<button class="btn btn-sm btn-danger uninstall-skill-btn" type="button" data-id="${esc(item.id)}">${esc(t("integrations.uninstallBtn"))}</button>`
        : `<button class="btn btn-sm btn-primary install-skill-btn" type="button" data-id="${esc(item.id)}">${esc(item.dirExists ? t("integrations.installBtn") : (en ? "Create & Install" : "创建目录并安装"))}</button>`;
      return `
        <div class="skill-target-card ${item.installed ? "installed" : ""}">
          <div>
            <div class="row-wrap" style="justify-content:space-between;margin-bottom:6px;">
              <strong style="font-size:13.5px;">${esc(name)}</strong>
              ${badge}
            </div>
            <div class="skill-path" title="${esc(item.skillsDir)}">${esc(item.skillsDir)}</div>
            <div style="font-size:11.5px;color:var(--muted);margin-top:6px;">${esc(desc)}</div>
          </div>
          <div class="row-wrap" style="justify-content:flex-end;">
            ${actionBtn}
          </div>
        </div>`;
    })
    .join("");

  grid.querySelectorAll(".install-skill-btn").forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        const res = await fetch("/api/integrations/install-skill", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetIds: [btn.dataset.id] }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Install failed");
        if (data.failed && data.failed.length) throw new Error(data.failed[0].error || "Install failed");
        if (integrationsData && data.targets) integrationsData.skillTargets = data.targets;
        renderSkillTargets(data.targets || []);
        showToast(t("toast.skillInstalled", { count: 1 }));
      } catch (err) {
        showToast(t("toast.opFailed", { err: err.message }));
        btn.disabled = false;
      }
    };
  });

  grid.querySelectorAll(".uninstall-skill-btn").forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        const res = await fetch("/api/integrations/uninstall-skill", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetId: btn.dataset.id }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Uninstall failed");
        if (integrationsData && data.targets) integrationsData.skillTargets = data.targets;
        renderSkillTargets(data.targets || []);
        showToast(t("toast.skillUninstalled"));
      } catch (err) {
        showToast(t("toast.opFailed", { err: err.message }));
        btn.disabled = false;
      }
    };
  });
}

function renderIntegrationsUI() {
  const data = integrationsData;
  if (!data) return;
  const en = isEnUi();

  renderSkillTargets(data.skillTargets || []);

  const pGrid = $("skillPromptsGrid");
  const prompts = data.skillPrompts || [];
  if (pGrid) {
    pGrid.innerHTML = prompts
      .map((p, idx) => {
        const title = (en && p.titleEn) || p.title;
        const badge = (en && p.badgeEn) || p.badge || p.targetApp;
        const desc = (en && p.summaryEn) || p.description || "";
        const prompt = (en && p.promptEn) || p.prompt;
        return `
          <div class="guide-card" style="--guide-color:var(--accent);">
            <div>
              <div class="row-wrap" style="justify-content:space-between;margin-bottom:6px;">
                <strong style="font-size:13.5px;">${esc(title)}</strong>
                <span class="badge b-accent">${esc(badge)}</span>
              </div>
              <div style="font-size:12px;color:var(--muted);">${esc(desc)}</div>
              <details style="margin-top:8px;">
                <summary style="cursor:pointer;font-size:11.5px;color:var(--accent);">${esc(t("imports.previewPrompt"))}</summary>
                <div class="guide-preview">${esc(prompt)}</div>
              </details>
            </div>
            <div class="row-wrap">
              <button class="btn btn-sm btn-primary copy-skill-prompt-btn" type="button" data-idx="${idx}">${esc(t("imports.copyPrompt"))}</button>
            </div>
          </div>`;
      })
      .join("");

    pGrid.querySelectorAll(".copy-skill-prompt-btn").forEach((btn) => {
      btn.onclick = async () => {
        const item = prompts[Number(btn.dataset.idx)];
        if (!item) return;
        const prompt = (isEnUi() && item.promptEn) || item.prompt;
        try {
          await navigator.clipboard.writeText(prompt);
          const old = btn.textContent;
          btn.textContent = t("imports.copied");
          setTimeout(() => { btn.textContent = old; }, 2000);
          showToast(t("toast.copied"));
        } catch {
          showToast(t("toast.copyFailed"));
        }
      };
    });
  }

  if ($("mcpCmdHint") && data.mcpCommand) {
    const cmdStr = [data.mcpCommand, ...(data.mcpArgs || [])].join(" ");
    $("mcpCmdHint").textContent = en ? `Local stdio command: ${cmdStr}` : `本地标准启动命令：${cmdStr}`;
  }
  renderMcpConfigBox();

  const tGrid = $("mcpToolsGrid");
  if (tGrid) {
    tGrid.innerHTML = (data.mcpTools || [])
      .map((tool) => {
        const title = (en && tool.titleEn) || tool.title;
        const desc = (en && tool.summaryEn) || tool.description;
        return `
          <div class="mcp-tool-card">
            <span class="mcp-tool-name">${esc(tool.name)}</span>
            <strong style="font-size:13px;">${esc(title)}</strong>
            <div style="font-size:12px;color:var(--muted);">${esc(desc)}</div>
          </div>`;
      })
      .join("");
  }
}

async function loadIntegrations() {
  try {
    const res = await fetch("/api/integrations/overview");
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load");
    integrationsData = data;
    renderIntegrationsUI();
  } catch (err) {
    showToast(t("toast.opFailed", { err: err.message }));
  }
}

if ($("refreshIntegrationsBtn")) {
  $("refreshIntegrationsBtn").onclick = loadIntegrations;
}

if ($("installAllSkillsBtn")) {
  $("installAllSkillsBtn").onclick = async () => {
    if (!integrationsData?.skillTargets) await loadIntegrations();
    const detected = (integrationsData?.skillTargets || [])
      .filter((t) => t.dirExists && !t.installed)
      .map((t) => t.id);
    if (!detected.length) {
      showToast("所有已检测到的客户端目录均已安装完成！");
      return;
    }
    $("installAllSkillsBtn").disabled = true;
    try {
      const res = await fetch("/api/integrations/install-skill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetIds: detected }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "批量安装失败");
      if (integrationsData && data.targets) integrationsData.skillTargets = data.targets;
      renderSkillTargets(data.targets || []);
      showToast(`已成功安装到 ${(data.installed || []).length} 个客户端目录！`);
    } catch (err) {
      showToast("批量安装失败：" + err.message);
    } finally {
      $("installAllSkillsBtn").disabled = false;
    }
  };
}

if ($("mcpConfigTabs")) {
  $("mcpConfigTabs").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    activeMcpConfigKey = btn.dataset.cfg || "desktopJson";
    $("mcpConfigTabs").querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderMcpConfigBox();
  });
}

if ($("copyMcpConfigBtn")) {
  $("copyMcpConfigBtn").onclick = async () => {
    const text = $("mcpConfigCode")?.textContent || "";
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      const old = $("copyMcpConfigBtn").innerHTML;
      $("copyMcpConfigBtn").textContent = "已复制 ✓";
      setTimeout(() => { $("copyMcpConfigBtn").innerHTML = old; }, 2000);
      showToast("已复制 MCP 配置到剪贴板");
    } catch {
      showToast("复制失败，请手动选中复制");
    }
  };
}

if ($("testMcpBtn")) {
  $("testMcpBtn").onclick = async () => {
    $("testMcpBtn").disabled = true;
    $("mcpTestBadge").className = "badge b-muted";
    $("mcpTestBadge").textContent = t("integrations.mcpTesting");
    $("mcpTestDetail").style.display = "block";
    $("mcpTestDetail").textContent = t("integrations.mcpTesting");
    try {
      const res = await fetch("/api/integrations/test-mcp", { method: "POST" });
      const data = await res.json();
      if (data.ok) {
        $("mcpTestBadge").className = "badge b-ok";
        $("mcpTestBadge").textContent = t("integrations.mcpOk", { ms: data.latencyMs, count: data.toolCount });
        const toolChips = (data.tools || []).map((name) => `<code>${esc(name)}</code>`).join(" ");
        $("mcpTestDetail").innerHTML = `<strong style="color:var(--ok);">${esc(t("integrations.mcpDetailOk", { server: data.serverName || "year-letter-mcp", ms: data.latencyMs, tools: "" }))}</strong>${toolChips}`;
        showToast(t("toast.mcpOk", { count: data.toolCount, ms: data.latencyMs }));
      } else {
        $("mcpTestBadge").className = "badge b-warn";
        $("mcpTestBadge").textContent = t("integrations.mcpFail");
        $("mcpTestDetail").innerHTML = `<strong style="color:var(--danger);">${esc(t("integrations.mcpFail"))}: </strong>${esc(data.error || "Unknown")}`;
        showToast(t("toast.opFailed", { err: data.error || "" }));
      }
    } catch (err) {
      $("mcpTestBadge").className = "badge b-warn";
      $("mcpTestBadge").textContent = t("integrations.mcpFail");
      $("mcpTestDetail").textContent = t("toast.opFailed", { err: err.message });
    } finally {
      $("testMcpBtn").disabled = false;
    }
  };
}

// =========================================================================
// 第六轮四大破圈体验：火漆拆封仪式 + 金句海报工坊 + 2027 时间胶囊 + 灵魂画像
// =========================================================================

// 1. 正文 blockquote 悬停一键制海报轻按钮
function enhanceLetterBlockquotes() {
  const container = $("letterPaperInner");
  if (!container) return;
  container.querySelectorAll("blockquote").forEach((bq) => {
    const oldBtn = bq.querySelector(".quote-poster-btn");
    if (oldBtn) oldBtn.remove();
    const rawText = (bq.textContent || "").replace(/\s+/g, " ").trim();
    if (rawText.length < 4) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "quote-poster-btn";
    btn.textContent = t("poster.quoteAction");
    btn.onclick = (ev) => {
      ev.stopPropagation();
      openPosterModal({ quote: rawText });
    };
    bq.appendChild(btn);
  });
}

// 2. 复古火漆信封拆封仪式
let envelopeTimer = null;

function openEnvelopeRitual() {
  const overlay = $("envelopeOverlay");
  const env = $("ritualEnvelope");
  if (!overlay || !env) return;
  clearTimeout(envelopeTimer);
  env.classList.remove("opening");
  overlay.classList.remove("fading");
  overlay.classList.add("open");
}

function closeEnvelopeRitual() {
  const overlay = $("envelopeOverlay");
  const env = $("ritualEnvelope");
  if (!overlay || !env) return;
  clearTimeout(envelopeTimer);
  overlay.classList.remove("open", "fading");
  env.classList.remove("opening");
}

function triggerEnvelopeBreakSeal() {
  const overlay = $("envelopeOverlay");
  const env = $("ritualEnvelope");
  if (!overlay || !env || env.classList.contains("opening")) return;
  env.classList.add("opening");
  envelopeTimer = setTimeout(() => {
    overlay.classList.add("fading");
    envelopeTimer = setTimeout(() => {
      closeEnvelopeRitual();
      applyTemplatePreview(state.activeTemplateId, true);
    }, 420);
  }, 860);
}

if ($("openEnvelopeBtn")) $("openEnvelopeBtn").onclick = openEnvelopeRitual;
if ($("envelopeSkipBtn")) $("envelopeSkipBtn").onclick = closeEnvelopeRitual;
if ($("envelopeWaxBtn")) $("envelopeWaxBtn").onclick = triggerEnvelopeBreakSeal;

// 3. 金句分享海报工坊（对接 window.LetterPoster）
let posterRenderTimer = null;

function extractFirstLetterImage(md) {
  const m = String(md || "").match(/!\[[^\]]*\]\((\/reports\/images\/[a-zA-Z0-9._-]+\.(?:png|jpe?g|webp))\)/i);
  return m ? m[1] : "";
}

function populatePosterSkins() {
  const sel = $("posterSkinSelect");
  if (!sel) return;
  const current = sel.value || state.activeTemplateId || "cn-guofeng";
  const builtInIds = ["cn-guofeng", "cn-gaozhi", "cn-classic", "cn-handwriting", "en-parchment", "en-kraft", "en-linen"];
  const list = state.templates.length
    ? state.templates.filter((tpl) => builtInIds.includes(tpl.id) || (window.LetterPoster?.SKINS && window.LetterPoster.SKINS[tpl.id]))
    : builtInIds.map((id) => ({ id, name: id }));
  sel.innerHTML = list
    .map((tpl) => `<option value="${esc(tpl.id)}">${esc(getTplMeta(tpl).name)}</option>`)
    .join("");
  if (list.some((x) => x.id === current)) sel.value = current;
}

async function renderPosterNow() {
  const LP = window.LetterPoster;
  const canvas = $("posterCanvas");
  if (!LP || !canvas) return;
  const quote = ($("posterQuoteInput")?.value || "").trim() || (isEnUi() ? "A year remembered, written on paper." : "见字如面，把这一年写给未来的自己。");
  const templateId = $("posterSkinSelect")?.value || state.activeTemplateId || "cn-guofeng";
  const includeImage = Boolean($("posterIncludeImgCheck")?.checked && state.posterImageUrl);
  const author = ($("posterAuthorInput")?.value || "").trim();
  const contentLang = isChineseText(quote) ? "zh" : "en";

  try {
    await LP.renderPosterCanvas(canvas, {
      quote,
      subtitle: contentLang === "en" ? "2026 Year-End Letter" : "二零二六 · 岁末来信",
      author,
      dateLabel: "2026.12",
      lang: contentLang,
      ratio: state.posterRatio,
      templateId,
      includeImage,
      imageUrl: includeImage ? state.posterImageUrl : "",
    });
  } catch (err) {
    showToast(t("poster.toastRenderFail", { err: err.message || String(err) }));
  }
}

function schedulePosterRender() {
  clearTimeout(posterRenderTimer);
  posterRenderTimer = setTimeout(renderPosterNow, 120);
}

function openPosterModal(opts = {}) {
  const modal = $("posterModal");
  const LP = window.LetterPoster;
  if (!modal || !LP) return;

  populatePosterSkins();
  const skinSel = $("posterSkinSelect");
  if (skinSel && Array.from(skinSel.options).some((o) => o.value === state.activeTemplateId)) {
    skinSel.value = state.activeTemplateId;
  }

  const md = state.currentMarkdown || "";
  const contentLang = md ? (isChineseText(md) ? "zh" : "en") : uiLang();
  state.posterQuotes = LP.extractQuotes(md, contentLang) || [];
  state.posterImageUrl = extractFirstLetterImage(md);

  const hasImg = Boolean(state.posterImageUrl);
  if ($("posterIncludeImgCheck")) {
    $("posterIncludeImgCheck").checked = hasImg;
    $("posterIncludeImgCheck").disabled = !hasImg;
  }
  if ($("posterNoImgHint")) {
    $("posterNoImgHint").style.display = hasImg ? "none" : "block";
  }

  const qList = $("posterQuotesList");
  if (qList) {
    if (!state.posterQuotes.length) {
      qList.innerHTML = `<div style="font-size:12px;color:var(--muted);">${esc(t("poster.quotesEmpty"))}</div>`;
    } else {
      qList.innerHTML = state.posterQuotes
        .map((q, i) => `<button class="poster-quote-chip${!opts.quote && i === 0 ? " active" : ""}" type="button" data-qidx="${i}">${esc(q)}</button>`)
        .join("");
      qList.querySelectorAll(".poster-quote-chip").forEach((btn) => {
        btn.onclick = () => {
          qList.querySelectorAll(".poster-quote-chip").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          $("posterQuoteInput").value = state.posterQuotes[Number(btn.dataset.qidx)] || "";
          schedulePosterRender();
        };
      });
    }
  }

  const initialQuote = opts.quote || state.posterQuotes[0] || (isEnUi() ? "A year remembered, written on paper." : "这一年的所有坚持与迷茫，终将在岁末汇成照亮明年的微光。");
  if ($("posterQuoteInput")) $("posterQuoteInput").value = initialQuote;
  if ($("posterAuthorInput") && !$("posterAuthorInput").value.trim()) {
    $("posterAuthorInput").value = isEnUi() ? "From My 2026 Year-End Letter" : "摘自我的 2026 年度长信";
  }

  modal.classList.add("open");
  renderPosterNow();
}

function closePosterModal() {
  $("posterModal")?.classList.remove("open");
}

if ($("openPosterBtn")) $("openPosterBtn").onclick = () => openPosterModal();
if ($("posterCloseBtn")) $("posterCloseBtn").onclick = closePosterModal;
if ($("posterModal")) {
  $("posterModal").addEventListener("click", (e) => {
    if (e.target === $("posterModal")) closePosterModal();
  });
}
if ($("posterRatioSeg")) {
  $("posterRatioSeg").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    state.posterRatio = btn.dataset.ratio || "portrait";
    $("posterRatioSeg").querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    schedulePosterRender();
  });
}
if ($("posterQuoteInput")) $("posterQuoteInput").oninput = schedulePosterRender;
if ($("posterSkinSelect")) $("posterSkinSelect").onchange = schedulePosterRender;
if ($("posterIncludeImgCheck")) $("posterIncludeImgCheck").onchange = schedulePosterRender;
if ($("posterAuthorInput")) $("posterAuthorInput").oninput = schedulePosterRender;

if ($("posterDownloadBtn")) {
  $("posterDownloadBtn").onclick = async () => {
    await renderPosterNow();
    window.LetterPoster?.downloadPng($("posterCanvas"), `2026-letter-poster-${state.posterRatio}.png`);
    showToast(t("poster.toastDownloaded"));
  };
}
if ($("posterCopyBtn")) {
  $("posterCopyBtn").onclick = async () => {
    await renderPosterNow();
    const res = await window.LetterPoster?.copyPngToClipboard($("posterCanvas"));
    showToast(res?.ok ? t("poster.toastCopied") : t("poster.toastCopyFallback"));
  };
}

// 4. 2027 回信时间胶囊（撰写 + 封存 + 历史页收藏柜）
function renderCapsuleCardsHtml(list) {
  if (!list || !list.length) {
    return `<div style="color:var(--muted);font-size:13px;grid-column:1/-1;">${esc(t("capsule.emptyVault"))}</div>`;
  }
  return list
    .map((cap) => {
      const statusText = cap.isUnlocked
        ? t("capsule.unlocked")
        : t("capsule.countdown", { days: cap.daysRemaining, date: cap.unlockDate });
      return `
        <div class="capsule-card" data-cid="${esc(cap.id)}">
          <div class="row-wrap" style="justify-content:space-between;">
            <span class="capsule-seal-badge">${esc(statusText)}</span>
            ${cap.moodTag ? `<span class="badge b-muted">${esc(cap.moodTag)}</span>` : ""}
          </div>
          ${cap.title ? `<strong style="font-family:var(--font-serif);font-size:15.5px;">${esc(cap.title)}</strong>` : ""}
          <div class="capsule-content clamped">${esc(cap.content)}</div>
          <div class="row-wrap" style="justify-content:space-between;padding-top:8px;border-top:1px dashed var(--border);font-size:11.5px;color:var(--muted);">
            <span>${esc(fmtShortDate(cap.createdAt))}</span>
            <div class="row-wrap">
              <button class="btn btn-sm btn-ghost cap-expand-btn" type="button" style="color:var(--accent);">${esc(t("capsule.expandBtn"))}</button>
              <button class="btn btn-sm btn-danger cap-del-btn" type="button" data-cid="${esc(cap.id)}">${esc(t("capsule.deleteBtn"))}</button>
            </div>
          </div>
        </div>`;
    })
    .join("");
}

function bindCapsuleCardActions(container) {
  if (!container) return;
  container.querySelectorAll(".cap-expand-btn").forEach((btn) => {
    btn.onclick = () => {
      const card = btn.closest(".capsule-card");
      const contentEl = card?.querySelector(".capsule-content");
      if (!contentEl) return;
      const clamped = contentEl.classList.toggle("clamped");
      btn.textContent = clamped ? t("capsule.expandBtn") : (isEnUi() ? "Collapse" : "收起");
    };
  });
  container.querySelectorAll(".cap-del-btn").forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        const res = await fetch("/api/capsules/" + encodeURIComponent(btn.dataset.cid), { method: "DELETE" });
        if (!res.ok) {
          const d = await res.json();
          throw new Error(d.error || "Delete failed");
        }
        showToast(t("capsule.toastDeleted"));
        await loadCapsules();
      } catch (err) {
        showToast(t("toast.opFailed", { err: err.message }));
        btn.disabled = false;
      }
    };
  });
}

function renderCapsulesUI() {
  const vault = $("capsulesVaultGrid");
  if (vault) {
    vault.innerHTML = renderCapsuleCardsHtml(state.capsules);
    bindCapsuleCardActions(vault);
  }
  const preview = $("letterCapsulesPreview");
  if (preview) {
    if (!state.capsules.length) {
      preview.innerHTML = "";
    } else {
      preview.innerHTML = `<div class="capsule-grid">${renderCapsuleCardsHtml(state.capsules.slice(0, 4))}</div>`;
      bindCapsuleCardActions(preview);
    }
  }
}

async function loadCapsules() {
  try {
    const res = await fetch("/api/capsules");
    const data = await res.json();
    state.capsules = Array.isArray(data.capsules) ? data.capsules : [];
    renderCapsulesUI();
  } catch {
    // 忽略偶发加载失败
  }
}

if ($("capsuleMoodChips")) {
  $("capsuleMoodChips").addEventListener("click", (e) => {
    const btn = e.target.closest(".mood-chip");
    if (!btn) return;
    state.capsuleMoodKey = btn.dataset.moodKey || "capsule.moodCalm";
    $("capsuleMoodChips").querySelectorAll(".mood-chip").forEach((b) => b.classList.toggle("active", b === btn));
  });
}

if ($("sealCapsuleBtn")) {
  $("sealCapsuleBtn").onclick = async () => {
    const content = ($("capsuleContentInput")?.value || "").trim();
    if (content.length < 4) {
      showToast(t("capsule.toastNeedText"));
      return;
    }
    const title = ($("capsuleTitleInput")?.value || "").trim();
    const unlockDate = ($("capsuleUnlockDateInput")?.value || "2027-12-23").trim();
    const moodTag = t(state.capsuleMoodKey || "capsule.moodCalm");
    const btn = $("sealCapsuleBtn");
    const span = btn.querySelector("span");
    btn.disabled = true;
    if (span) span.textContent = t("capsule.sealingBtn");
    try {
      const res = await fetch("/api/capsules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          content,
          moodTag,
          unlockDate,
          language: uiLang(),
          letterRef: state.viewingLetterLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      $("capsuleTitleInput").value = "";
      $("capsuleContentInput").value = "";
      showToast(t("capsule.toastSealed", { date: data.capsule?.unlockDate || unlockDate }));
      await loadCapsules();
    } catch (err) {
      showToast(t("toast.opFailed", { err: err.message }));
    } finally {
      btn.disabled = false;
      if (span) span.textContent = t("capsule.sealBtn");
    }
  };
}
if ($("refreshCapsulesBtn")) $("refreshCapsulesBtn").onclick = loadCapsules;

// 5. 2026 年度灵魂画像 + 关键词云 + 好奇心标本馆 + 月度节奏时间轴
const ARCHETYPE_SVG_ICONS = {
  feather: '<svg class="icon" style="width:18px;height:18px;" viewBox="0 0 24 24"><path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z"/><line x1="16" y1="8" x2="2" y2="22"/><line x1="17.5" y1="15" x2="9" y2="15"/></svg>',
  heart: '<svg class="icon" style="width:18px;height:18px;" viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
  compass: '<svg class="icon" style="width:18px;height:18px;" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>',
  lamp: '<svg class="icon" style="width:18px;height:18px;" viewBox="0 0 24 24"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.74V17h8v-2.26A7 7 0 0 0 12 2z"/></svg>',
  sparkles: '<svg class="icon" style="width:18px;height:18px;" viewBox="0 0 24 24"><path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/></svg>',
  book: '<svg class="icon" style="width:18px;height:18px;" viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  shield: '<svg class="icon" style="width:18px;height:18px;" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
};

function renderArchetypeIcon(iconName) {
  const key = String(iconName || "").trim().toLowerCase();
  return ARCHETYPE_SVG_ICONS[key] || ARCHETYPE_SVG_ICONS.sparkles;
}

function renderPortraitUI() {
  const sec = $("soulPortraitSection");
  if (!sec) return;
  const p = state.portrait;
  const en = isEnUi();
  if (!p) {
    if ($("portraitArchetypes")) {
      $("portraitArchetypes").innerHTML = `<div style="color:var(--muted);font-size:13px;">${esc(t("portrait.empty"))}</div>`;
    }
    if ($("portraitKeywords")) $("portraitKeywords").innerHTML = "";
    if ($("portraitCabinet")) $("portraitCabinet").innerHTML = "";
    if ($("portraitTimeline")) $("portraitTimeline").innerHTML = "";
    return;
  }

  // 年度特质原型卡片
  const archEl = $("portraitArchetypes");
  if (archEl) {
    archEl.innerHTML = (p.archetypes || [])
      .map((a) => `
        <div class="archetype-card">
          <div class="row-wrap" style="justify-content:space-between;">
            <span class="archetype-icon" aria-hidden="true">${renderArchetypeIcon(a.icon)}</span>
          </div>
          <div class="archetype-title">${esc(en ? (a.titleEn || a.titleZh) : a.titleZh)}</div>
          <div class="archetype-tagline">${esc(en ? (a.taglineEn || a.taglineZh) : a.taglineZh)}</div>
          <div class="archetype-evidence">${esc(en ? (a.evidenceEn || a.evidenceZh) : a.evidenceZh)}</div>
        </div>`)
      .join("");
  }

  // 2026 年度关键词云（点击过滤下方项目记忆卡）
  const kwEl = $("portraitKeywords");
  if (kwEl) {
    kwEl.innerHTML = (p.keywords || [])
      .map((k) => {
        const w = Math.max(1, Math.min(5, Number(k.weight) || 2));
        return `<button class="kw-pill w-${w}" type="button" data-kw="${esc(k.label)}" title="${esc(k.label)} (${esc(k.count)})">${esc(k.label)}</button>`;
      })
      .join("");
    kwEl.querySelectorAll(".kw-pill").forEach((btn) => {
      btn.onclick = () => {
        const kw = btn.dataset.kw || "";
        if ($("projectSearch")) {
          $("projectSearch").value = kw;
          renderProjectCards(kw);
          $("projectsWrap")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      };
    });
  }

  // 跨界好奇心标本馆（每张支持一键制成海报）
  const cabEl = $("portraitCabinet");
  if (cabEl) {
    cabEl.innerHTML = (p.curiosityCabinet || [])
      .map((item, idx) => `
        <div class="specimen-card">
          <div>
            <div class="row-wrap" style="justify-content:space-between;margin-bottom:8px;">
              <span class="badge b-muted">${esc(item.month || "2026")}</span>
              <span class="badge b-accent">${esc(item.theme || "")}</span>
            </div>
            <div class="specimen-q">“${esc(item.question)}”</div>
          </div>
          <div class="row-wrap" style="justify-content:flex-end;">
            <button class="btn btn-sm specimen-poster-btn" type="button" data-sidx="${idx}">${esc(t("portrait.makePosterBtn"))}</button>
          </div>
        </div>`)
      .join("");
    cabEl.querySelectorAll(".specimen-poster-btn").forEach((btn) => {
      btn.onclick = () => {
        const spec = (p.curiosityCabinet || [])[Number(btn.dataset.sidx)];
        if (spec) openPosterModal({ quote: spec.question });
      };
    });
  }

  // 月度情绪与节奏时间轴
  const tlEl = $("portraitTimeline");
  if (tlEl) {
    tlEl.innerHTML = (p.rhythmTimeline || [])
      .map((m) => `
        <div class="rhythm-item">
          <div class="row-wrap" style="justify-content:space-between;margin-bottom:6px;">
            <strong style="font-family:var(--font-serif);font-size:15px;">${esc(m.month)}</strong>
            <span class="badge b-muted">${esc(t("archive.itemCount", { count: m.itemCount }))}</span>
          </div>
          ${Array.isArray(m.focusThemes) && m.focusThemes.length ? `<div class="row-wrap" style="margin-bottom:6px;">${m.focusThemes.slice(0, 4).map((th) => `<span class="badge b-accent">${esc(th)}</span>`).join("")}</div>` : ""}
          ${m.moodAndRhythm ? `<div style="font-size:12.5px;color:var(--ink-soft);margin-bottom:4px;"><strong>${esc(t("portrait.rhythmLabel"))}：</strong>${esc(m.moodAndRhythm)}</div>` : ""}
          ${m.workLifeShift ? `<div style="font-size:12.5px;color:var(--ink-soft);margin-bottom:4px;"><strong>${esc(t("portrait.shiftLabel"))}：</strong>${esc(m.workLifeShift)}</div>` : ""}
          ${m.blindSpotsOrTensions ? `<div style="font-size:12px;color:var(--muted);"><strong>${esc(t("portrait.tensionLabel"))}：</strong>${esc(m.blindSpotsOrTensions)}</div>` : ""}
        </div>`)
      .join("");
  }
}

// 语言切换全局响应：无缝重绘全站动态区块并智能联动双语定论信与信纸
function syncDynamicLanguage(lang) {
  syncLangButtons(lang);
  if (lang === "zh-TW") lang = "zh";
  if ($("chatPrompt")) {
    const zhDefault = "你好！请用一句简短的中文介绍一下你自己。";
    const enDefault = "Hello! Please introduce yourself in one short sentence.";
    const cur = $("chatPrompt").value.trim();
    if (lang === "en" && cur === zhDefault) $("chatPrompt").value = enDefault;
    if (lang === "zh" && cur === enDefault) $("chatPrompt").value = zhDefault;
  }
  if ($("extLetterSource")) {
    const cur = $("extLetterSource").value.trim();
    if (lang === "en" && cur === "豆包") $("extLetterSource").value = "Doubao";
    if (lang === "zh" && cur === "Doubao") $("extLetterSource").value = "豆包";
  }
  if (state.templates.length) renderTemplatesUI();
  if (!state.viewingHistory) {
    switchLetterLanguage(lang, { autoTemplate: true, animate: true });
  } else {
    enhanceLetterBlockquotes();
  }
  renderHistoryUI();
  if (state.corpus) renderArchiveUI();
  renderPortraitUI();
  renderCapsulesUI();
  if ($("posterModal")?.classList.contains("open")) {
    populatePosterSkins();
    schedulePosterRender();
  }
  if (state.guides.length) renderImportsUI();
  if (state.settings) renderSettingsUI();
  if (state.localClis.length) renderLocalClisUI();
  if (integrationsData) renderIntegrationsUI();
  if (state.lastStatus) renderStatusUI(state.lastStatus);
}

if (I18N) {
  I18N.applyDomTranslations();
  syncLangButtons(I18N.getLang());
  I18N.onChange((nextLang) => {
    syncDynamicLanguage(nextLang);
  });
}

// 初始化入口与欢迎引导页自动触发检查
Promise.all([loadTemplates(), loadLetters(), loadArchive(), loadCapsules()]).finally(() => {
  pollStatus();
  const params = new URLSearchParams(window.location.search);
  const forceWelcome = params.get("welcome") === "1";
  let seen = false;
  try { seen = Boolean(localStorage.getItem(WELCOME_SEEN_KEY)); } catch { seen = false; }
  if (forceWelcome || !seen) {
    openWelcome();
  }
});
