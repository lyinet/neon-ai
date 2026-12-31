import { promises as fs } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { startRecapStats } from "../recap/generate.mjs";

// The main server may listen beyond the loopback interface. Keep the recap
// local and same-origin even in that configuration.
export function localRequest(req: IncomingMessage): boolean {
  const host = req.headers.host || "";
  const remote = req.socket.remoteAddress || "";
  const site = req.headers["sec-fetch-site"];
  return /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host)
    && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(remote)
    && (!site || site === "same-origin" || site === "none")
    && (!req.headers.origin || req.headers.origin === "http://" + host);
}

const scalar = (value: unknown) => typeof value === "string" ? value : null;
const count = (value: unknown) => typeof value === "number" ? value : null;
const nonNeg = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
const text = (value: unknown, max: number) => {
  if (typeof value !== "string") return null;
  const clean = value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ").trim();
  return Array.from(clean).slice(0, max).join("");
};
const textList = (value: unknown, maxItems: number, maxChars: number) =>
  Array.isArray(value) ? value.slice(0, maxItems).map(item => text(item, maxChars)).filter((item): item is string => !!item) : [];
const sourceList = (value: unknown, maxItems: number, maxChars: number) => {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value.slice(0, maxItems)) {
    const name = text(Array.isArray(item) ? item[0] : item, maxChars);
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
};

function projectFields(value: unknown) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error();
  const out = [];
  for (const raw of value.slice(0, 12)) {
    if (!raw || typeof raw !== "object") continue;
    const p = raw as Record<string, unknown>;
    const name = text(p.project, 60);
    if (name === null) continue;
    const turns = nonNeg(p.turns), assistant = nonNeg(p.assistantMessages);
    const tools = nonNeg(p.toolActions), sessions = nonNeg(p.sessions);
    if (turns === null || assistant === null || tools === null || sessions === null) continue;
    const sources = sourceList(p.sources, 4, 40);
    const row: Record<string, unknown> = { project: name, turns, assistantMessages: assistant, toolActions: tools, sessions };
    // Never ship an empty array for a field the player does not render.
    if (sources.length) row.sources = sources;
    out.push(row);
  }
  return out;
}

function tokenFields(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const u = value as Record<string, unknown>;
  const keys = ["total", "input", "output", "cacheRead", "cacheWrite", "reasoning", "fresh", "requests"] as const;
  const nums: Record<string, number> = {};
  for (const key of keys) {
    const n = nonNeg(u[key]);
    if (n === null) return null;
    nums[key] = n;
  }
  const monthlyRaw = Array.isArray(u.monthly) ? u.monthly : [];
  if (monthlyRaw.length !== 12) return null;
  const monthly = [];
  for (let i = 0; i < 12; i++) {
    const m = monthlyRaw[i];
    if (!m || typeof m !== "object") return null;
    const row = m as Record<string, unknown>;
    const total = nonNeg(row.total), input = nonNeg(row.input), output = nonNeg(row.output);
    const cacheRead = nonNeg(row.cacheRead), cacheWrite = nonNeg(row.cacheWrite);
    const fresh = nonNeg(row.fresh), requests = nonNeg(row.requests);
    if ([total, input, output, cacheRead, cacheWrite, fresh, requests].some(n => n === null)) return null;
    monthly.push({ month: i + 1, total, input, output, cacheRead, cacheWrite, fresh, requests });
  }
  const rows = (list: unknown, max: number) => {
    if (!Array.isArray(list)) return [];
    const out: { label: string; tokens: number; requests: number }[] = [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      const label = text(r.label, 40), tokens = nonNeg(r.tokens), requests = nonNeg(r.requests);
      if (!label || tokens === null || requests === null || tokens <= 0) continue;
      out.push({ label, tokens, requests });
    }
    if (out.length <= max) return out;
    const named = out.filter(row => row.label !== "Other");
    const folded = out.filter(row => row.label === "Other");
    const sorted = [...named].sort((a, b) => b.tokens - a.tokens || a.label.localeCompare(b.label));
    const top = sorted.slice(0, max - 1), rest = sorted.slice(max - 1);
    const tokens = rest.reduce((n, row) => n + row.tokens, 0) + folded.reduce((n, row) => n + row.tokens, 0);
    const requests = rest.reduce((n, row) => n + row.requests, 0) + folded.reduce((n, row) => n + row.requests, 0);
    top.push({ label: "Other", tokens, requests });
    return top;
  };
  const hitRate = typeof u.hitRate === "number" && Number.isFinite(u.hitRate) && u.hitRate >= 0 && u.hitRate <= 1 ? u.hitRate : 0;
  return {
    source: u.source === "local" ? "local" : "magpie",
    available: u.available === true && nums.total > 0,
    total: nums.total, input: nums.input, output: nums.output,
    cacheRead: nums.cacheRead, cacheWrite: nums.cacheWrite, reasoning: nums.reasoning,
    fresh: nums.fresh, requests: nums.requests, hitRate,
    monthly,
    byClient: rows(u.byClient, 5),
    byModelFamily: rows(u.byModelFamily, 5),
  };
}

function dossierFields(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const d = value as Record<string, unknown>;
  const projectCards = [];
  if (Array.isArray(d.projectCards)) {
    for (const raw of d.projectCards.slice(0, 4)) {
      if (!raw || typeof raw !== "object") continue;
      const c = raw as Record<string, unknown>;
      const project = text(c.project, 60), whatBuilt = text(c.whatBuilt, 240);
      if (!project || !whatBuilt) continue;
      const act = c.activity && typeof c.activity === "object" ? c.activity as Record<string, unknown> : null;
      projectCards.push({
        project, whatBuilt,
        dateRange: text(c.dateRange, 40), hardProblems: text(c.hardProblems, 180),
        evolution: text(c.evolution, 200), personalityAndObsession: text(c.personalityAndObsession, 200),
        notableMoments: textList(c.notableMoments, 2, 140),
        activity: act ? { turns: nonNeg(act.turns), assistantMessages: nonNeg(act.assistantMessages),
          toolActions: nonNeg(act.toolActions), sessions: nonNeg(act.sessions) } : null,
      });
    }
  }
  const monthCards = [];
  if (Array.isArray(d.monthCards)) {
    for (const raw of d.monthCards.slice(0, 12)) {
      if (!raw || typeof raw !== "object") continue;
      const c = raw as Record<string, unknown>;
      const month = text(c.month, 7);
      if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) continue;
      const act = c.activity && typeof c.activity === "object" ? c.activity as Record<string, unknown> : null;
      monthCards.push({
        month, itemCount: nonNeg(c.itemCount) ?? 0,
        focusThemes: textList(c.focusThemes, 4, 40),
        workLifeShift: text(c.workLifeShift, 180), moodAndRhythm: text(c.moodAndRhythm, 180),
        blindSpotsOrTensions: text(c.blindSpotsOrTensions, 180), narrativeSummary: text(c.narrativeSummary, 280),
        activity: act ? { turns: nonNeg(act.turns), assistantMessages: nonNeg(act.assistantMessages),
          toolActions: nonNeg(act.toolActions), sessions: nonNeg(act.sessions) } : null,
      });
    }
  }
  if (!projectCards.length && !monthCards.length) return null;
  const coverage = d.coverage && typeof d.coverage === "object" ? d.coverage as Record<string, unknown> : null;
  return {
    totalProjects: nonNeg(d.totalProjects) ?? projectCards.length,
    coverage: coverage ? {
      totalProjects: nonNeg(coverage.totalProjects) ?? 0, totalItems: nonNeg(coverage.totalItems) ?? 0,
      activeMonths: textList(coverage.activeMonths, 12, 7),
    } : null,
    projectCards, monthCards,
  };
}

function portraitFields(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const p = value as Record<string, unknown>;
  const archetypes = [];
  if (Array.isArray(p.archetypes)) {
    for (const raw of p.archetypes.slice(0, 2)) {
      if (!raw || typeof raw !== "object") continue;
      const a = raw as Record<string, unknown>;
      const titleEn = text(a.titleEn, 60), titleZh = text(a.titleZh, 40);
      if (!titleEn && !titleZh) continue;
      archetypes.push({
        id: text(a.id, 32),
        titleEn, titleZh,
        taglineEn: text(a.taglineEn, 160), taglineZh: text(a.taglineZh, 140),
        evidenceEn: text(a.evidenceEn, 180), evidenceZh: text(a.evidenceZh, 160),
      });
    }
  }
  const keywords = [];
  if (Array.isArray(p.keywords)) {
    for (const raw of p.keywords.slice(0, 12)) {
      if (!raw || typeof raw !== "object") continue;
      const k = raw as Record<string, unknown>;
      const label = text(k.label, 32), weight = nonNeg(k.weight);
      if (!label || weight === null) continue;
      keywords.push({ label, kind: k.kind === "project" ? "project" : "theme",
        count: nonNeg(k.count) ?? 0, weight: Math.max(1, Math.min(5, weight)) });
    }
  }
  const rhythmTimeline = [];
  if (Array.isArray(p.rhythmTimeline)) {
    for (const raw of p.rhythmTimeline.slice(0, 12)) {
      if (!raw || typeof raw !== "object") continue;
      const m = raw as Record<string, unknown>;
      const month = text(m.month, 7);
      if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) continue;
      rhythmTimeline.push({ month, itemCount: nonNeg(m.itemCount) ?? 0,
        focusThemes: textList(m.focusThemes, 4, 40), narrativeSummary: text(m.narrativeSummary, 200) });
    }
  }
  if (!archetypes.length && !keywords.length && !rhythmTimeline.length) return null;
  return { archetypes, keywords, rhythmTimeline };
}

// An accidentally copied corpus or dossier must never become a static download.
// Project only player inputs, even when an export has additional metadata.
function playerFields(value: unknown) {
  if (!value || typeof value !== "object") throw new Error();
  const s = value as Record<string, unknown>;
  if (!Array.isArray(s.clients) || !Array.isArray(s.keywords) || !Array.isArray(s.monthly)
    || !Array.isArray(s.hourly) || s.monthly.length !== 12 || s.hourly.length !== 24
    || !Number.isInteger(s.year) || !Number.isInteger(s.totalMessages)) throw new Error();
  function question(q: unknown) {
    if (!q || typeof q !== "object") return null;
    const item = q as Record<string, unknown>;
    return { timestamp: scalar(item.timestamp), text: scalar(item.text) };
  }
  const letter = s.letter && typeof s.letter === "object" ? s.letter as Record<string, unknown> : null;
  const quotes = letter?.quotes ?? letter?.letterQuotes;
  const titles = Array.isArray(s.titles) ? s.titles.slice(0, 8).map(raw => {
    if (!raw || typeof raw !== "object") return null;
    const t = raw as Record<string, unknown>;
    const title = text(t.title, 120);
    if (!title) return null;
    return { source: text(t.source, 40), title, timestamp: nonNeg(t.timestamp) };
  }).filter(Boolean) : [];
  return {
    sampled: s.sampled === true, hoursUnavailable: s.hoursUnavailable === true,
    clientsUnavailable: s.clientsUnavailable === true, conversationsUnavailable: s.conversationsUnavailable === true,
    year: s.year, timeZone: scalar(s.timeZone), totalMessages: s.totalMessages,
    totalTurns: count(s.totalTurns), totalCharacters: count(s.totalCharacters),
    totalConversations: count(s.totalConversations), estimatedConversations: s.estimatedConversations === true,
    longestStreak: count(s.longestStreak), activeDays: count(s.activeDays),
    assistantMessages: nonNeg(s.assistantMessages), toolActions: nonNeg(s.toolActions),
    sessions: nonNeg(s.sessions), backgroundSessions: nonNeg(s.backgroundSessions),
    subagentSessions: nonNeg(s.subagentSessions),
    nightOwlIndex: count(s.nightOwlIndex), hourly: s.hourly.map(count),
    monthly: s.monthly.map(m => ({ month: count(m.month), messages: count(m.messages), turns: count(m.turns),
      assistantMessages: nonNeg(m.assistantMessages), toolActions: nonNeg(m.toolActions), sessions: nonNeg(m.sessions) })),
    clients: s.clients.map(c => ({ client: scalar(c.client), messages: count(c.messages),
      turns: nonNeg(c.turns), assistantMessages: nonNeg(c.assistantMessages),
      toolActions: nonNeg(c.toolActions), sessions: nonNeg(c.sessions) })),
    keywords: s.keywords.slice(0, 10).map(k => ({ key: scalar(k.key), count: count(k.count) })),
    firstQuestion: question(s.firstQuestion), lastQuestion: question(s.lastQuestion),
    projects: projectFields(s.projects), titles,
    tokenUsage: tokenFields(s.tokenUsage), dossier: dossierFields(s.dossier), portrait: portraitFields(s.portrait),
    letter: letter && {
      theme: scalar(letter.theme ?? letter.annualTheme), sentence: scalar(letter.sentence),
      quotes: Array.isArray(quotes) ? quotes.slice(0, 2).map(scalar) : [],
      portrait: scalar(letter.portrait), title: scalar(letter.title), comment: scalar(letter.comment),
      wish: scalar(letter.wish ?? letter.nextYearWish),
    },
  };
}

// Wait briefly for cached or fast rebuilds; hand slow ones to the background.
function settleBriefly<T>(job: Promise<T>, ms: number): Promise<{ pending: true } | { value: T }> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    timer = setTimeout(() => resolve({ pending: true }), ms);
    job.then(value => {
      if (timer) clearTimeout(timer);
      resolve({ value });
    }, error => {
      if (timer) clearTimeout(timer);
      reject(error);
    });
  });
}

export async function serveRecap(req: IncomingMessage, res: ServerResponse, root: string,
  route: "/recap-demo.html" | "/stats.json") {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (!localRequest(req)) {
    res.writeHead(403).end();
    return;
  }
  if (route === "/recap-demo.html") {
    try {
      const html = await fs.readFile(path.join(root, "recap-demo.html"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html);
    } catch {
      res.writeHead(404).end();
    }
    return;
  }
  try {
    const locale = req.headers["x-recap-language"];
    const result = await settleBriefly(
      startRecapStats(root, typeof locale === "string" ? locale : "en"),
      350,
    );
    if ("pending" in result) {
      res.writeHead(202, { "Content-Type": "application/json; charset=utf-8", "Retry-After": "1" })
        .end(JSON.stringify({ pending: true }));
      return;
    }
    const input = result.value;
    if (input === null) { res.writeHead(404).end(); return; }
    const stats = playerFields(input);
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify(stats));
  } catch {
    res.writeHead(422).end();
  }
}
