// @ts-check
/**
 * Pure ESM. Pass every original message before sampling, deduplication or
 * truncation. A sample cannot be extrapolated to a year of activity.
 *
 * @typedef {object} RecapMessage
 * @property {string} client Public client name, never a file name.
 * @property {number|string} timestamp Unix milliseconds or ISO date-time with Z/offset.
 * @property {string} role Only user and assistant messages enter the recap.
 * @property {string|number} [project] Used for grouping only.
 * @property {string|number} [conversationId] Scoped to the client when available.
 * @property {number} [length] Original Unicode code point count, including whitespace.
 * @property {string} [text] Required unless length is supplied. Only approved words can appear in excerpts.
 *
 * @typedef {object} RecapLetter Reviewed, pre-masked extracts only. Never pass a full letter.
 * @property {string} [theme]
 * @property {string} [sentence]
 * @property {string[]} [quotes] First two lines in reading order.
 * @property {string} [portrait]
 * @property {string} [title]
 * @property {string} [comment]
 * @property {string} [wish]
 *
 * @typedef {object} RecapOptions
 * @property {number} year Calendar year, always explicit.
 * @property {string} [timeZone] IANA zone, default UTC.
 * @property {string} [locale] Defaults to English. Also accepts zh, zh-CN and zh-TW.
 * @property {RecapLetter} [letter] Optional reviewed highlights for the recap player.
 *
 * @typedef {ReturnType<typeof buildRecapStats>} RecapStats
 */

/** @param {Record<string, string[]>} rows */
function translations(rows) {
  const column = (/** @type {number} */ n) => Object.freeze(
    Object.fromEntries(Object.entries(rows).map(([key, values]) => [key, values[n]])),
  );
  return Object.freeze({ en: column(0), zh: column(1), "zh-TW": column(2) });
}

export const RECAP_LABELS = translations({
  year: ["Year", "年份", "年份"],
  timeZone: ["Time zone", "时区", "時區"],
  totalConversations: ["Conversations", "总对话数", "總對話數"],
  estimatedConversations: ["Estimated conversations", "估算对话数", "估算對話數"],
  totalMessages: ["Messages", "总消息数", "總訊息數"],
  totalTurns: ["User turns", "用户轮次", "使用者回合數"],
  messages: ["Messages", "消息数", "訊息數"],
  turns: ["User turns", "用户轮次", "使用者回合數"],
  skipped: ["Skipped records", "跳过的记录", "略過的紀錄"],
  invalid: ["Invalid records", "无效记录", "無效紀錄"],
  otherRole: ["Other roles", "其他角色", "其他角色"],
  outsideYear: ["Outside the year", "年度以外", "年度以外"],
  activeDays: ["Active days", "活跃天数", "活躍天數"],
  longestStreak: ["Longest streak in days", "最长连续天数", "最長連續天數"],
  clients: ["Clients", "客户端", "用戶端"],
  client: ["Client", "客户端", "用戶端"],
  topClient: ["Top client", "最常用客户端", "最常使用的用戶端"],
  share: ["Share of messages", "消息占比", "訊息佔比"],
  monthly: ["Monthly activity", "月度曲线", "月度曲線"],
  month: ["Month", "月份", "月份"],
  busiestMonth: ["Busiest month", "最忙月份", "最忙月份"],
  nightOwlIndex: ["Night owl index", "夜猫子指数", "夜貓子指數"],
  hourly: ["User turns by hour", "各小时用户轮次", "每小時使用者回合數"],
  periods: ["Time of day", "时段分布", "時段分布"],
  night: ["Night", "凌晨", "凌晨"],
  morning: ["Morning", "上午", "上午"],
  afternoon: ["Afternoon", "下午", "下午"],
  evening: ["Evening", "晚间", "晚間"],
  totalCharacters: ["Total characters", "总字数", "總字數"],
  keywords: ["Keywords", "关键词", "關鍵字"],
  count: ["Count", "次数", "次數"],
  turnsWithText: ["User turns with text", "有正文的用户轮次", "有內文的使用者回合數"],
  firstQuestion: ["First question", "年初第一问", "年初第一問"],
  lastQuestion: ["Last question", "年末最后一问", "年末最後一問"],
  timestamp: ["Time", "时间", "時間"],
  text: ["Masked excerpt", "脱敏摘录", "遮蔽後的摘錄"],
  annualTheme: ["Theme of the year", "年度主题", "年度主題"],
  letter: ["Annual letter", "年度回顾信", "年度回顧信"],
  theme: ["Theme", "主题", "主題"],
  sentence: ["Theme in your letter", "主题解读", "主題解讀"],
  quotes: ["Quotes", "金句", "金句"],
  portrait: ["Portrait", "人物画像", "人物畫像"],
  title: ["Title of the year", "年度称号", "年度稱號"],
  comment: ["Portrait note", "画像评语", "畫像評語"],
  wish: ["Next year’s wish", "明年寄语", "明年寄語"],
  letterQuotes: ["From your letter", "信件金句", "信件金句"],
  invalidYear: ["Specify a four-digit year.", "请指定四位数年份。", "請指定四位數年份。"],
  invalidZone: ["Unknown time zone.", "时区无效。", "時區無效。"],
  overflow: ["Character count is too large.", "总字数超出范围。", "總字數超出範圍。"],
});

/** @param {string} locale */
function language(locale) {
  if (/^zh-(TW|HK|MO|Hant)\b/i.test(locale)) return "zh-TW";
  return /^zh(-|$)/i.test(locale) ? "zh" : "en";
}

// Output vocabulary is closed. Free text, project names, addresses, identifiers
// and paths cannot become keywords, even if repeated in every prompt.
const topics = translations({
  animation: ["Animation", "动画", "動畫"],
  code: ["Code", "代码", "程式碼"],
  data: ["Data", "数据", "資料"],
  database: ["Database", "数据库", "資料庫"],
  debugging: ["Debugging", "调试", "除錯"],
  design: ["Design", "设计", "設計"],
  documentation: ["Documentation", "文档", "文件"],
  image: ["Image", "图像", "圖像"],
  learning: ["Learning", "学习", "學習"],
  model: ["Model", "模型", "模型"],
  music: ["Music", "音乐", "音樂"],
  performance: ["Performance", "性能", "效能"],
  planning: ["Planning", "规划", "規劃"],
  privacy: ["Privacy", "隐私", "隱私"],
  project: ["Project", "项目", "專案"],
  reading: ["Reading", "阅读", "閱讀"],
  research: ["Research", "研究", "研究"],
  security: ["Security", "安全", "安全"],
  testing: ["Testing", "测试", "測試"],
  translation: ["Translation", "翻译", "翻譯"],
  writing: ["Writing", "写作", "寫作"],
});

const topicByWord = new Map([
  ["code", "code"], ["coding", "code"], ["编程", "code"], ["程式設計", "code"],
  ["debug", "debugging"], ["learn", "learning"], ["test", "testing"],
  ["tests", "testing"], ["translate", "translation"], ["write", "writing"],
  ["plan", "planning"], ["优化", "performance"], ["優化", "performance"],
]);
for (const dictionary of Object.values(topics)) {
  for (const [key, word] of Object.entries(dictionary)) topicByWord.set(word.toLowerCase(), key);
}
const connectors = new Set((
  "how why when where what which can could should do does i we my a an the for of with to in and " +
  "help please improve make explain build create 如何 怎么 怎麼 怎样 怎樣 为什么 為什麼 什么 什麼 " +
  "能否 可以 请 請 帮 幫 我 的 和 与 與 用 做 提高 改进 改進"
).split(" "));
const hanWords = [...topicByWord.keys(), ...connectors]
  .filter(word => /^\p{Script=Han}/u.test(word))
  .sort((a, b) => b.length - a.length);
// Longest Chinese match first (e.g. database before data). Consume whole
// Latin identifiers so a fragment of an unknown identifier never matches.
const words = new RegExp(hanWords.join("|") + "|[a-z0-9_]+|[^\\s]", "giu");
// Scan only dictionary hits on the full corpus. The more detailed masking
// tokenizer (including every unknown character) runs on at most two prompts.
const topicWords = new RegExp([...topicByWord.keys()]
  .sort((a, b) => b.length - a.length)
  .map(word => /^[a-z]/.test(word) ? "\\b" + word + "\\b" : word)
  .join("|"), "gi");

/** @param {string} text @param {Map<string, number>} counts */
function countTopics(text, counts) {
  const seen = new Set();
  for (const [word] of text.matchAll(topicWords)) {
    const key = topicByWord.get(word.toLowerCase());
    if (key) seen.add(key);
  }
  for (const key of seen) counts.set(key, (counts.get(key) ?? 0) + 1);
}

/** @param {string} text */
function maskedExcerpt(text) {
  const parts = [];
  for (const [word] of text.matchAll(words)) {
    const token = word.toLowerCase();
    if ((token === "?" || token === "？") && parts.length) {
      parts[parts.length - 1] += token;
      break;
    }
    const safe = connectors.has(token) || topicByWord.has(token);
    if (parts.length >= 24) {
      if (parts.at(-1) !== "…") parts.push("…");
      break;
    }
    if (safe) parts.push(token);
    else if (parts.at(-1) !== "…") parts.push("…");
  }
  if (!parts.length) return null;
  return parts.join(" ").replace(/(?<=\p{Script=Han}|…) (?=\p{Script=Han}|…)/gu, "");
}

// A source label can itself contain a path or a user-supplied import label.
// Unknown clients still count separately but only receive a numbered alias.
const publicClients = new Map([
  "Devin CLI", "OpenCode", "Grok CLI", "MimoCode", "DeepSeek Harness", "OpenBot",
  "T3 Code", "Cursor", "LobeHub", "Claude Code", "WorkBuddy", "Gemini CLI",
  "Antigravity", "Trae CN", "Qoder", "Qoder CN", "Codex", "Phanthy Code",
  "CodeArts", "Pi", "ZCode", "Kiro", "Qwen Code", "Official Imports", "ChatGPT",
  "Claude", "Gemini", "Kimi", "Hark", "Doubao", "DoubaoWork", "Grok", "DeepSeek",
].map(name => [name.toLowerCase(), name]));

const isoDateTime = /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i;

/** @param {number|string} value */
export function instant(value) {
  if (typeof value === "number") {
    return Number.isInteger(value) && Math.abs(value) <= 8640000000000000 ? value : NaN;
  }
  const match = typeof value === "string" && isoDateTime.exec(value);
  if (!match) return NaN;
  // Date.parse normalizes impossible dates such as February 30 into March.
  const day = Number(match[3]);
  if (day > 28 && new Date(Date.UTC(+match[1], +match[2], 0)).getUTCDate() < day) return NaN;
  return Date.parse(value);
}

/** @param {string} zone @param {string} error */
function calendar(zone, error) {
  if (typeof zone !== "string") throw new RangeError(error);
  if (zone === "UTC") {
    return (/** @type {number} */ ms) => {
      const date = new Date(ms);
      return [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), date.getUTCHours()];
    };
  }
  /** @type {Intl.DateTimeFormat} */
  let format;
  try {
    format = new Intl.DateTimeFormat("en", {
      timeZone: zone, year: "numeric", month: "numeric", day: "numeric",
      hour: "numeric", hourCycle: "h23",
    });
  } catch {
    throw new RangeError(error);
  }
  return (/** @type {number} */ ms) => {
    const parts = format.formatToParts(ms);
    const part = (/** @type {string} */ name) => Number(parts.find(p => p.type === name)?.value);
    return [part("year"), part("month"), part("day"), part("hour")];
  };
}

/** @param {string} text */
function characterCount(text) {
  if (!/[\uD800-\uDBFF]/.test(text)) return text.length;
  let size = 0;
  for (const _ of text) size++;
  return size;
}

/** @param {unknown} value */
function groupName(value) {
  if (typeof value === "string") return value.trim();
  return Number.isSafeInteger(value) ? String(value) : "";
}

/** @param {Set<number>} days */
function longestRun(days) {
  let best = 0;
  for (const start of days) {
    if (days.has(start - 1)) continue;
    let end = start + 1;
    while (days.has(end)) end++;
    best = Math.max(best, end - start);
  }
  return best;
}

/** @param {{timestamp: number, text: string} | null} question */
function excerpt(question) {
  return question && {
    timestamp: new Date(question.timestamp).toISOString(),
    text: maskedExcerpt(question.text),
  };
}

/**
 * Count all in-year chat messages. A turn is one user prompt, including
 * unanswered prompts. User turns drive days, streaks, hours and keywords.
 * Counts of messages drive client shares (0..1) and busiest month.
 * Missing conversation IDs give a client/project estimate. A group with
 * identified conversations contributes no additional anonymous conversation.
 * Monthly buckets use months 1..12. Hourly buckets use local hours 0..23.
 * The night owl index is the percentage of turns before 06:00. Keywords are
 * ranked by turns mentioning each topic. Only text-bearing turns participate.
 * First/last questions use ISO UTC instants and masked text or null if missing.
 *
 * @param {readonly RecapMessage[]} messages Full, unsampled input in any order.
 * @param {RecapOptions} options
 */
export function buildRecapStats(messages, { year, timeZone = "UTC", locale = "en", letter }) {
  const lang = language(locale);
  const labels = RECAP_LABELS[lang];
  if (!Number.isInteger(year) || year < 1000 || year > 9999) throw new RangeError(labels.invalidYear);
  const localTime = calendar(timeZone, labels.invalidZone);
  const skipped = { invalid: 0, otherRole: 0, outsideYear: 0 };
  const monthly = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, messages: 0, turns: 0 }));
  /** @type {number[]} */
  const hourly = Array(24).fill(0);
  /** @type {Set<number>} */
  const active = new Set();
  /** @type {Map<string, number>} */
  const counts = new Map();
  /** @type {Map<string, {messages: number, ids: Set<string>, projects: Map<string, boolean>}>} */
  const byClient = new Map();
  let totalMessages = 0, totalTurns = 0, totalCharacters = 0, turnsWithText = 0;
  let estimatedConversations = false;
  let first = null, last = null;

  for (const record of messages) {
    const client = typeof record?.client === "string" ? record.client.trim().toLowerCase() : "";
    if (!client || typeof record.role !== "string") {
      skipped.invalid++;
      continue;
    }
    if (record.role !== "user" && record.role !== "assistant") {
      skipped.otherRole++;
      continue;
    }
    const timestamp = instant(record.timestamp);
    const text = typeof record.text === "string" ? record.text : null;
    const size = record.length;
    if (!Number.isFinite(timestamp) || (size == null ? text === null : !Number.isSafeInteger(size) || size < 0)) {
      skipped.invalid++;
      continue;
    }
    const [y, month, day, hour] = localTime(timestamp);
    if (y !== year) {
      skipped.outsideYear++;
      continue;
    }

    totalMessages++;
    totalCharacters += size ?? characterCount(text ?? "");
    if (!Number.isSafeInteger(totalCharacters)) throw new RangeError(labels.overflow);
    monthly[month - 1].messages++;
    let source = byClient.get(client);
    if (!source) {
      source = { messages: 0, ids: new Set(), projects: new Map() };
      byClient.set(client, source);
    }
    source.messages++;
    const project = groupName(record.project);
    const id = groupName(record.conversationId);
    if (id) {
      source.ids.add(id);
      source.projects.set(project, true);
    } else {
      estimatedConversations = true;
      if (!source.projects.has(project)) source.projects.set(project, false);
    }

    if (record.role !== "user") continue;
    totalTurns++;
    monthly[month - 1].turns++;
    hourly[hour]++;
    // Civil dates are consecutive across DST even when midnights are 23/25 hours apart.
    active.add(Date.UTC(year, month - 1, day) / 86400000);
    if (text?.trim()) {
      turnsWithText++;
      countTopics(text, counts);
    }
    if (!first || timestamp < first.timestamp) first = { timestamp, text: text ?? "" };
    if (!last || timestamp >= last.timestamp) last = { timestamp, text: text ?? "" };
  }

  let totalConversations = 0;
  const clients = [];
  let anonymous = 0;
  for (const [name, source] of byClient) {
    totalConversations += source.ids.size;
    for (const identified of source.projects.values()) if (!identified) totalConversations++;
    clients.push({
      client: publicClients.get(name) ?? labels.client + " " + ++anonymous,
      messages: source.messages,
      share: source.messages / totalMessages,
    });
  }
  // Stable ties use input order for clients and the earliest month for peaks.
  clients.sort((a, b) => b.messages - a.messages);
  let busiestMonth = null;
  for (const bucket of monthly) {
    if (bucket.messages > (busiestMonth?.messages ?? 0)) busiestMonth = bucket;
  }
  const sumHours = (/** @type {number} */ start) =>
    hourly.slice(start, start + 6).reduce((sum, n) => sum + n, 0);
  const periods = { night: sumHours(0), morning: sumHours(6), afternoon: sumHours(12), evening: sumHours(18) };
  const keywords = [...counts]
    .sort(([a, n], [b, m]) => m - n || (a < b ? -1 : 1))
    .slice(0, 10)
    .map(([key, count]) => ({ key, label: topics[lang][key], count }));

  return {
    year, timeZone, locale: lang, labels, skipped,
    totalConversations, estimatedConversations, totalMessages, totalTurns,
    activeDays: active.size, longestStreak: longestRun(active),
    clients, topClient: clients[0] ?? null, monthly, busiestMonth,
    // Percentage of user turns in [00:00, 06:00) in the selected time zone.
    nightOwlIndex: totalTurns ? 100 * periods.night / totalTurns : 0,
    hourly, periods, totalCharacters, keywords, turnsWithText,
    firstQuestion: excerpt(first), lastQuestion: excerpt(last),
    letter: letter ? letterHighlights(letter) : null,
    annualTheme: /** @type {string | null} */ (null),
    letterQuotes: /** @type {string[]} */ ([]),
  };
}

/** @param {RecapLetter} letter */
function letterHighlights(letter) {
  // Copy known scalar extracts only. Do not serialize the rest of a source object.
  const line = (/** @type {unknown} */ value) =>
    typeof value === "string" ? Array.from(value.trim()).slice(0, 140).join("") : "";
  return {
    theme: line(letter.theme), sentence: line(letter.sentence),
    quotes: Array.isArray(letter.quotes) ? letter.quotes.slice(0, 2).map(line) : [],
    portrait: line(letter.portrait), title: line(letter.title),
    comment: line(letter.comment), wish: line(letter.wish),
  };
}
