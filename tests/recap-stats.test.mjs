// Run directly with Node >=18. All fixtures are synthetic, with no file or service inputs.
import test from "node:test";
import assert from "node:assert/strict";
import { buildRecapStats, RECAP_LABELS } from "../recap/stats.mjs";

const options = { year: 2026 };
const prompt = (timestamp, extra = {}) => ({
  timestamp, client: "Codex", role: "user", project: "FixtureGarden", length: 1, ...extra,
});
const ask = (timestamp, text, extra = {}) =>
  prompt(timestamp, { length: undefined, text, ...extra });
const at = Date.UTC(2026, 0, 1);
const day = 86400000;
const sum = values => values.reduce((a, b) => a + b, 0);

function checkTotals(stats, size) {
  assert.equal(stats.totalMessages + sum(Object.values(stats.skipped)), size);
  assert.equal(sum(stats.clients.map(c => c.messages)), stats.totalMessages);
  assert.equal(sum(stats.monthly.map(m => m.messages)), stats.totalMessages);
  assert.equal(sum(stats.monthly.map(m => m.turns)), stats.totalTurns);
  assert.equal(sum(stats.hourly), stats.totalTurns);
  assert.equal(sum(Object.values(stats.periods)), stats.totalTurns);
  assert.ok(Math.abs(sum(stats.clients.map(c => c.share)) - Number(stats.totalMessages > 0)) < 1e-12);
  assert.deepEqual(JSON.parse(JSON.stringify(stats)), stats);
}

test("empty input has zero-filled curves, English labels and no invented peaks or excerpts", () => {
  const stats = buildRecapStats([], options);
  checkTotals(stats, 0);
  assert.equal(stats.locale, "en");
  assert.equal(stats.timeZone, "UTC");
  assert.equal(stats.labels.totalTurns, "User turns");
  assert.equal(stats.estimatedConversations, false);
  for (const field of ["totalConversations", "totalMessages", "totalTurns", "activeDays",
    "longestStreak", "totalCharacters", "nightOwlIndex", "turnsWithText"]) {
    assert.equal(stats[field], 0);
  }
  for (const field of ["firstQuestion", "lastQuestion", "topClient", "busiestMonth", "annualTheme"]) {
    assert.equal(stats[field], null);
  }
  assert.deepEqual(stats.monthly, Array.from({ length: 12 }, (_, i) =>
    ({ month: i + 1, messages: 0, turns: 0 })));
  assert.deepEqual(stats.hourly, Array(24).fill(0));
  assert.deepEqual(stats.periods, { night: 0, morning: 0, afternoon: 0, evening: 0 });
  assert.deepEqual(stats.clients, []);
  assert.deepEqual(stats.keywords, []);
  assert.deepEqual(stats.letterQuotes, []);
});

test("one client counts repeated full messages beyond sample limits and counts Unicode code points", () => {
  const body = "🌿".repeat(500) + " test testing 测试";
  const row = Object.freeze(ask(at, body));
  const messages = Object.freeze([
    ...Array(1001).fill(row),
    Object.freeze(prompt(at + 1, { role: "assistant", length: 7000 })),
  ]);
  const stats = buildRecapStats(messages, options);
  checkTotals(stats, messages.length);
  assert.equal(stats.totalCharacters, 1001 * Array.from(body).length + 7000);
  assert.equal(stats.totalMessages, 1002);
  assert.equal(stats.totalTurns, 1001);
  assert.equal(stats.turnsWithText, 1001);
  assert.equal(stats.totalConversations, 1);
  assert.equal(stats.estimatedConversations, true);
  assert.equal(stats.activeDays, 1);
  assert.equal(stats.longestStreak, 1);
  assert.equal(stats.nightOwlIndex, 100);
  assert.deepEqual(stats.clients, [{ client: "Codex", messages: 1002, share: 1 }]);
  assert.deepEqual(stats.topClient, stats.clients[0]);
  assert.deepEqual(stats.busiestMonth, { month: 1, messages: 1002, turns: 1001 });
  assert.deepEqual(stats.keywords, [{ key: "testing", label: "Testing", count: 1001 }]);
});

test("year boundaries use instants including offsets, independent of order or machine zone", () => {
  const rows = [
    ask("2026-12-31T23:59:59.999Z", "How to test?"),
    ask("2027-01-01T00:00:00Z", "Design"),
    ask("2026-01-01T00:00:00+01:00", "Security"),
    ask("2025-12-31T23:00:00-01:00", "How to code?"),
    prompt("2026-12-31T23:59:59-01:00"),
    prompt(at - 1),
    prompt(at + day),
  ];
  const stats = buildRecapStats(rows, options);
  checkTotals(stats, rows.length);
  assert.deepEqual(stats.skipped, { invalid: 0, otherRole: 0, outsideYear: 4 });
  assert.equal(stats.totalTurns, 3);
  assert.equal(stats.activeDays, 3);
  assert.equal(stats.longestStreak, 2);
  assert.deepEqual(stats.firstQuestion, { timestamp: "2026-01-01T00:00:00.000Z", text: "how to code?" });
  assert.deepEqual(stats.lastQuestion, { timestamp: "2026-12-31T23:59:59.999Z", text: "how to test?" });
  assert.deepEqual(stats.keywords.map(k => k.key), ["code", "testing"]);
  assert.deepEqual(stats.monthly.map(m => m.messages), [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(buildRecapStats([...rows].reverse(), options), stats);
});

test("selected civil time zone controls both year boundaries and hours", () => {
  const rows = [
    prompt("2025-12-31T15:59:59.999Z"),
    prompt("2025-12-31T16:00:00Z"),
    prompt("2026-12-31T15:59:59.999Z"),
    prompt("2026-12-31T16:00:00Z"),
  ];
  const stats = buildRecapStats(rows, { ...options, timeZone: "Asia/Shanghai" });
  checkTotals(stats, rows.length);
  assert.equal(stats.totalMessages, 2);
  assert.equal(stats.longestStreak, 1);
  assert.equal(stats.busiestMonth.month, 1);
  assert.equal(stats.hourly[0], 1);
  assert.equal(stats.hourly[23], 1);
  assert.equal(stats.nightOwlIndex, 50);
  assert.equal(stats.firstQuestion.timestamp, "2025-12-31T16:00:00.000Z");
  assert.equal(stats.lastQuestion.timestamp, "2026-12-31T15:59:59.999Z");
});

test("leap day, DST and duplicated local hours preserve civil-day streaks", () => {
  const zone = { year: 2024, timeZone: "America/New_York" };
  const rows = [
    "2024-03-01T05:30:00Z", "2024-02-28T05:30:00Z", "2024-02-29T05:30:00Z",
    "2024-03-11T04:30:00Z", "2024-03-10T05:30:00Z", "2024-03-09T05:30:00Z",
    "2024-03-12T04:30:00Z", "2024-11-03T05:30:00Z", "2024-11-03T06:30:00Z",
  ].map(ts => prompt(ts));
  const stats = buildRecapStats(rows, zone);
  checkTotals(stats, rows.length);
  assert.equal(stats.longestStreak, 4);
  assert.equal(stats.activeDays, 8);
  assert.equal(stats.hourly[0], 7);
  assert.equal(stats.hourly[1], 2);
  assert.equal(stats.monthly[1].messages, 2);
  assert.equal(stats.busiestMonth.month, 3);
});

test("distinct client-scoped conversation IDs and user-only activity", () => {
  const rows = [
    prompt(at, { conversationId: "a" }),
    ask(at + day, "Design", { client: "Cursor", role: "assistant", conversationId: "a" }),
    prompt(at + 2 * day, { conversationId: "a", client: " CODEX ", project: "FixtureCloud" }),
    prompt(at + 2 * day, { conversationId: "b" }),
    prompt(at + day, { role: "tool" }),
    prompt(at + day, { role: "system" }),
  ];
  const stats = buildRecapStats(rows, options);
  checkTotals(stats, rows.length);
  assert.equal(stats.totalConversations, 3);
  assert.equal(stats.estimatedConversations, false);
  assert.equal(stats.totalMessages, 4);
  assert.equal(stats.totalTurns, 3);
  assert.equal(stats.skipped.otherRole, 2);
  assert.equal(stats.totalCharacters, 9);
  assert.equal(stats.activeDays, 2);
  assert.equal(stats.longestStreak, 1);
  assert.deepEqual(stats.topClient, { client: "Codex", messages: 3, share: 0.75 });
  assert.deepEqual(stats.keywords, []);
});

test("project estimate separates clients and avoids adding an anonymous duplicate to known IDs", () => {
  const rows = [
    prompt(at), prompt(at, { client: "Cursor" }), prompt(at, { project: "Other" }),
    prompt(at, { conversationId: "a" }), prompt(at, { conversationId: "b" }),
  ];
  for (const order of [rows, [...rows].reverse()]) {
    const stats = buildRecapStats(order, options);
    assert.equal(stats.totalConversations, 4);
    assert.equal(stats.estimatedConversations, true);
    assert.equal(stats.totalMessages, 5);
  }
});

test("numeric IDs, including zero, work across records without copying grouping metadata", () => {
  const rows = [
    prompt(at, { conversationId: 0, project: 42 }),
    prompt(at + 1, { conversationId: "0" }),
    prompt(at + 2, { conversationId: 7 }),
    prompt(at + 3, { conversationId: "7" }),
  ];
  const stats = buildRecapStats(rows, options);
  assert.equal(stats.totalConversations, 2);
  assert.equal(stats.estimatedConversations, false);
  assert.equal(stats.totalMessages, 4);
  const missing = buildRecapStats([prompt(at, { project: {}, conversationId: {} })], options);
  assert.equal(missing.totalMessages, 1);
  assert.equal(missing.estimatedConversations, true);
});

test("night is 00:00–05:59, six-hour periods count user turns only", () => {
  const rows = [0, 5, 6, 11, 12, 17, 18, 23].map(h => prompt(at + h * 3600000 + 3599999));
  rows.push(prompt(at, { role: "assistant" }));
  const stats = buildRecapStats(rows, options);
  checkTotals(stats, rows.length);
  assert.deepEqual(stats.periods, { night: 2, morning: 2, afternoon: 2, evening: 2 });
  assert.equal(stats.nightOwlIndex, 25);
});

test("metadata-only turns keep their true positions and supplied full lengths", () => {
  const rows = [prompt(at), ask(at + 1, "Animation", { length: 1200 }), prompt(at + 2, { length: 0 })];
  const stats = buildRecapStats(rows, options);
  assert.equal(stats.totalCharacters, 1201);
  assert.equal(stats.turnsWithText, 1);
  assert.deepEqual(stats.firstQuestion, { timestamp: new Date(at).toISOString(), text: null });
  assert.deepEqual(stats.lastQuestion, { timestamp: new Date(at + 2).toISOString(), text: null });
  assert.equal(stats.keywords[0].key, "animation");
  const assistant = buildRecapStats([ask(at, "How?", { role: "assistant" })], options);
  checkTotals(assistant, 1);
  assert.equal(assistant.firstQuestion, null);
  assert.equal(assistant.lastQuestion, null);
  assert.equal(assistant.nightOwlIndex, 0);
  assert.equal(assistant.activeDays, 0);
});

test("masked endpoints, keywords and anonymous sources never echo arbitrary input fields", () => {
  const metadata = {
    client: "UnknownFixtureSource", project: "/MockDepot/HiddenProject",
    conversationId: "OnlyForGrouping",
  };
  const rows = [
    ask(at, "How can I improve HiddenWord performance?", metadata),
    ask(at, "HiddenWord <FixtureMarkup> 12345 /MockDepot/HiddenProject", metadata),
    ask(at, "如何测试虚拟标记动画？", { ...metadata, client: "OtherFixtureSource" }),
  ];
  const stats = buildRecapStats(rows, options);
  assert.equal(stats.firstQuestion.text, "how can i improve … performance?");
  assert.equal(stats.lastQuestion.text, "如何测试…动画？");
  assert.equal(stats.clients.length, 2);
  assert.equal(stats.topClient.client, "Client 1");
  assert.equal(stats.clients[1].client, "Client 2");
  assert.doesNotMatch(JSON.stringify(stats),
    /fixture|hidden|onlyforgrouping|mockdepot|虚拟标记|12345|[<>]/i);
  const masked = buildRecapStats([rows[1]], options);
  assert.equal(masked.firstQuestion.text, "…");
  assert.deepEqual(masked.keywords, []);
  assert.ok(buildRecapStats([ask(at, "code ".repeat(500))], options).firstQuestion.text.length < 150);
});

test("locale-independent keyword counts, translated labels, aligned English, simplified and traditional keys", () => {
  const rows = [ask(at, "Animation animation 测试"), ask(at + 1, "动画與測試"), ask(at + 2, "動畫")];
  assert.deepEqual(Object.keys(RECAP_LABELS), ["en", "zh", "zh-TW"]);
  for (const [locale, lang, title, topic, second] of [
    ["en", "en", "Keywords", "Animation", "Testing"],
    ["zh-CN", "zh", "关键词", "动画", "测试"],
    ["zh-TW", "zh-TW", "關鍵字", "動畫", "測試"],
    ["zh-Hant", "zh-TW", "關鍵字", "動畫", "測試"],
    ["xx", "en", "Keywords", "Animation", "Testing"],
  ]) {
    const stats = buildRecapStats(rows, { ...options, locale });
    assert.equal(stats.locale, lang);
    assert.equal(stats.labels.keywords, title);
    assert.deepEqual(Object.keys(stats.labels), Object.keys(RECAP_LABELS.en));
    for (const value of Object.values(stats.labels)) assert.ok(value.trim());
    for (const key of Object.keys(stats)) {
      if (!["locale", "labels"].includes(key)) assert.ok(stats.labels[key], key);
    }
    assert.deepEqual(stats.keywords, [
      { key: "animation", label: topic, count: 3 }, { key: "testing", label: second, count: 2 },
    ]);
    assert.equal(stats.annualTheme, null);
    assert.deepEqual(stats.letterQuotes, []);
  }
});

test("Chinese terms prefer the longest match and English terms exclude identifier fragments", () => {
  const rows = [
    ask(at, "数据库 資料庫 DATABASE designTest animation_1 test123 3project"),
    ask(at + 1, "编程 程式設計 coding CODE"),
  ];
  for (const locale of ["en", "zh", "zh-TW"]) {
    const stats = buildRecapStats(rows, { ...options, locale });
    assert.deepEqual(stats.keywords.map(k => [k.key, k.count]), [["code", 1], ["database", 1]]);
    assert.ok(stats.keywords.every(k => k.label.trim()));
  }
});

test("keyword ranking is capped without clipping its input or merging unrelated topics", () => {
  const keys = [
    "animation", "code", "data", "database", "debugging", "design", "documentation",
    "image", "learning", "model", "music", "performance", "planning", "privacy",
    "project", "reading", "research", "security", "testing", "translation", "writing",
  ];
  for (const locale of ["en", "zh", "zh-TW"]) {
    const settings = { ...options, locale };
    for (const key of keys) {
      const { keywords } = buildRecapStats([ask(at, key)], settings);
      assert.deepEqual(keywords.map(k => k.key), [key]);
      assert.ok(keywords[0].label.trim());
      if (locale !== "en") assert.match(keywords[0].label, /\p{Script=Han}/u);
    }
    const rows = [ask(at, keys.join(" ")), ask(at + 1, "Writing")];
    const stats = buildRecapStats(rows, settings);
    assert.deepEqual(stats.keywords.map(k => k.key), ["writing", ...keys.slice(0, 9)]);
    assert.equal(stats.keywords[0].count, 2);
  }
});

test("bad timestamps, impossible dates and invalid lengths never silently become January activity", () => {
  const rows = [
    prompt(NaN), prompt(Infinity), prompt(9e15), prompt("invalid"), prompt("2026-02-29T00:00:00Z"),
    prompt("2026-09-31T00:00:00Z"), prompt("2026-03-12T01:02:03"), prompt("2026-02-14"),
    prompt(at, { length: -2 }), prompt(at, { length: 1.2 }), prompt(at, { length: undefined }),
    prompt(at, { client: "  " }), null,
  ];
  const stats = buildRecapStats(rows, options);
  checkTotals(stats, rows.length);
  assert.equal(stats.skipped.invalid, rows.length);
  assert.equal(stats.activeDays, 0);
  assert.equal(stats.totalMessages, 0);
  assert.throws(() => buildRecapStats([], { year: 2026.5 }), { message: RECAP_LABELS.en.invalidYear });
  assert.throws(() => buildRecapStats([], { ...options, timeZone: "Invalid/Fixture", locale: "zh" }),
    { message: RECAP_LABELS.zh.invalidZone });
  assert.throws(() => buildRecapStats([prompt(at, { length: Number.MAX_SAFE_INTEGER }), prompt(at)], options),
    { message: RECAP_LABELS.en.overflow });
});

test("every day and hour of a leap year, reversed, covers all months without clipping", () => {
  const start = Date.UTC(2024, 0, 1);
  const rows = Array.from({ length: 366 * 24 }, (_, i) =>
    prompt(start + i * 3600000, { project: "Plot" + (i % 120) })).reverse();
  const stats = buildRecapStats(rows, { year: 2024 });
  checkTotals(stats, rows.length);
  assert.equal(stats.activeDays, 366);
  assert.equal(stats.longestStreak, 366);
  assert.equal(stats.totalConversations, 120);
  assert.deepEqual(stats.hourly, Array(24).fill(366));
  assert.deepEqual(stats.monthly.map(m => m.messages / 24), [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);
  assert.equal(stats.busiestMonth.month, 1);
  assert.equal(stats.nightOwlIndex, 25);
});
