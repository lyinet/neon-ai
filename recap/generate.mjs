// Adapt the local scan schema from src/letter-prompt.ts. Never log source
// records, filenames supplied by a client, parser errors or letter contents.
import { promises as fs } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { buildRecapStats, instant } from './stats.mjs';

import os from 'node:os';
import { loadMagpieUsage, summarizeLocalUsage } from './usage.mjs';
import { buildPortraitSummary } from './portrait.mjs';

const generator = 'neon-recap-scan-v2';
const legacyGenerators = new Set(['neon-recap-scan-v1']);
const MiB = 1024 * 1024;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// Discard a suspect line in full, before trimming or shortening. Only accept
// explicit theme/quote fields and the letter writer's Markdown conventions.
function excerpt(line, limit) {
  const clean = line.replace(/\*\*|__/g,'').trim();
  if (!clean || clean.length > 512 ||
      /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069@<>/\\\x60]|www\.|\b(?:\d{1,3}\.){3}\d{1,3}\b|(?:\d[\s.()+-]*){7,}|[\w-]{24,}|\b(?:api[ _-]?key|token|bearer|secret|password|private key)\b|密[钥鑰码碼]|口令|憑證|凭据/i.test(clean)) return '';
  return Array.from(clean).slice(0,limit).join('');
}

export function extractLetter(markdown) {
  let theme = '', heading = '', fence = '';
  const quotes = [], bold = [];
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    const code = line.match(/^(\x60{3,}|~{3,})/);
    if (code) {
      if (!fence) fence = code[1][0];
      else if (fence === code[1][0]) fence = '';
      continue;
    }
    if (fence || !line || line.length > 1024) continue;
    const plain = line.replace(/^#{1,6}\s+/, '').replace(/\*\*/g,'');
    const label = plain.match(/^(?:annual\s*theme|year(?:ly|['’]s)? theme|theme|年度主[题題]|年度关[键鍵]词|年度關鍵詞|主[题題])\s*[:：]\s*(.+)$/i);
    if (label) { theme ||= excerpt(label[1], 28); continue; }
    if (/^#\s+/.test(line)) { heading ||= excerpt(plain, 28); continue; }
    const quote = plain.match(/^(?:>\s*|(?:quote|letterQuote|金句|年度金句)\s*[12一二]?\s*[:：]\s*)(.+)$/i);
    if (quote) {
      const value = excerpt(quote[1],72);
      if (value && !quotes.includes(value) && quotes.length < 2) quotes.push(value);
    } else if (bold.length < 2 && /^\*\*[^*]+\*\*$/.test(line)) {
      const value = excerpt(line,72);
      if (value) bold.push(value);
    }
  }
  for (const value of bold) if (quotes.length < 2 && !quotes.includes(value)) quotes.push(value);
  return theme || heading || quotes.length ? {theme:theme || heading, quotes} : null;
}


const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;

// Sanitize any free-form profile text before it can enter the player summary.
// Absolute paths, contact details and long opaque tokens are masked.
function clipText(value, limit) {
  if (typeof value !== 'string') return '';
  const clean = value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\S+@\S+|(?:https?:\/\/|www\.)\S+|(?:[A-Za-z]:[\\/]|\/(?:home|Users|private|tmp)\/)\S+|(?:\+?\d[\s().-]*){7,}|[\w-]{30,}/gi, '…')
    .replace(/\s+/g, ' ').trim();
  return Array.from(clean).slice(0, limit).join('');
}
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validZone = zone => {
  if (typeof zone !== 'string' || !zone) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; }
};
const sum = list => list.reduce((a, b) => a + b, 0);

function normalizeActivity(activity, year) {
  if (!isObject(activity) || activity.year !== year || !isObject(activity.totals)) return null;
  const totals = activity.totals;
  const fields = ['sessions','backgroundSessions','subagentSessions','userTurns','assistantMessages','toolActions',
    'messages','totalCharacters','activeDays','longestStreak'];
  if (!fields.every(key => Number.isSafeInteger(totals[key]) && totals[key] >= 0)) return null;
  if (totals.messages !== totals.userTurns + totals.assistantMessages) return null;
  if (!Array.isArray(activity.hourly) || activity.hourly.length !== 24 ||
      !activity.hourly.every(n => Number.isSafeInteger(n) && n >= 0) || sum(activity.hourly) !== totals.userTurns) return null;
  if (!Array.isArray(activity.monthly) || activity.monthly.length !== 12) return null;
  const monthly = activity.monthly.map((m, i) => {
    if (!isObject(m) || (m.month != null && m.month !== i + 1)) return null;
    const out = {
      month: i + 1, userTurns: count(m.userTurns), assistantMessages: count(m.assistantMessages),
      toolActions: count(m.toolActions), sessions: count(m.sessions),
    };
    if (m.userTurns !== out.userTurns || m.assistantMessages !== out.assistantMessages ||
        m.toolActions !== out.toolActions || m.sessions !== out.sessions) return null;
    return out;
  });
  if (monthly.some(m => !m)) return null;
  if (sum(monthly.map(m => m.userTurns)) !== totals.userTurns ||
      sum(monthly.map(m => m.assistantMessages)) !== totals.assistantMessages ||
      sum(monthly.map(m => m.toolActions)) !== totals.toolActions ||
      sum(monthly.map(m => m.sessions)) !== totals.sessions) return null;
  if (!Array.isArray(activity.sources)) return null;
  const sources = [];
  for (const source of activity.sources) {
    if (!isObject(source) || typeof source.source !== 'string' || !source.source.trim()) return null;
    const turns = count(source.userTurns), assistant = count(source.assistantMessages);
    sources.push({
      source: clipText(source.source, 40), sessions: count(source.sessions),
      userTurns: turns, assistantMessages: assistant, toolActions: count(source.toolActions),
      messages: turns + assistant,
    });
  }
  if (sum(sources.map(s => s.messages)) !== totals.messages ||
      sum(sources.map(s => s.userTurns)) !== totals.userTurns ||
      sum(sources.map(s => s.assistantMessages)) !== totals.assistantMessages ||
      sum(sources.map(s => s.toolActions)) !== totals.toolActions ||
      sum(sources.map(s => s.sessions)) !== totals.sessions) return null;
  return { ...activity, totals, hourly: [...activity.hourly], monthly, sources };
}

function normalizeUsage(usage, activity, year, timeZone) {
  const fallback = () => summarizeLocalUsage(activity, { year, timeZone });
  let raw = usage;
  if (!isObject(raw) || typeof raw.available !== 'boolean') raw = fallback();
  const numeric = ['total','input','output','cacheRead','cacheWrite','reasoning','fresh','requests'];
  if (!numeric.every(key => Number.isSafeInteger(raw[key]) && raw[key] >= 0)) raw = fallback();
  const values = {};
  for (const key of numeric) values[key] = Number.isSafeInteger(raw[key]) && raw[key] >= 0 ? raw[key] : 0;
  const safe = raw.source === 'local' ? 'local' : 'magpie';
  const monthly = Array.from({ length: 12 }, (_, i) => {
    const m = Array.isArray(raw.monthly) ? raw.monthly[i] : null;
    return {
      month: i + 1,
      total: isObject(m) ? count(m.total) : 0,
      input: isObject(m) ? count(m.input) : 0,
      output: isObject(m) ? count(m.output) : 0,
      cacheRead: isObject(m) ? count(m.cacheRead) : 0,
      cacheWrite: isObject(m) ? count(m.cacheWrite) : 0,
      fresh: isObject(m) ? count(m.fresh) : 0,
      requests: isObject(m) ? count(m.requests) : 0,
    };
  });
  const list = (rows, limit) => {
    const parsed = (Array.isArray(rows) ? rows : []).filter(isObject).map(row => ({
      key: clipText(String(row.key ?? ''), 48) || '__other__',
      label: clipText(String(row.label ?? ''), 40) || 'Other',
      tokens: count(row.tokens), requests: count(row.requests),
    })).filter(row => row.tokens > 0);
    if (parsed.length <= limit) return parsed;
    const named = parsed.filter(row => row.label !== 'Other');
    const folded = parsed.filter(row => row.label === 'Other');
    const sorted = [...named].sort((a, b) => b.tokens - a.tokens || a.label.localeCompare(b.label));
    const top = sorted.slice(0, limit - 1), rest = sorted.slice(limit - 1);
    const tokens = sum(rest.map(row => row.tokens)) + sum(folded.map(row => row.tokens));
    const requests = sum(rest.map(row => row.requests)) + sum(folded.map(row => row.requests));
    top.push({ key: '__other__', label: 'Other', tokens, requests });
    return top;
  };
  return {
    source: safe, available: raw.available === true && values.total > 0,
    total: values.total, input: values.input, output: values.output,
    cacheRead: values.cacheRead, cacheWrite: values.cacheWrite, reasoning: values.reasoning,
    fresh: values.fresh, requests: values.requests,
    hitRate: Number.isFinite(raw.hitRate) && raw.hitRate >= 0 && raw.hitRate <= 1 ? raw.hitRate : 0,
    monthly,
    byClient: list(raw.byClient, 9),
    byModelFamily: list(raw.byModelFamily, 9),
  };
}

function projectName(value) {
  return clipText(value, 60);
}
function matchProject(name, projects) {
  const key = projectName(name).toLowerCase();
  if (!key) return null;
  let exact = null, partial = null;
  for (const p of projects) {
    const candidate = projectName(p.project).toLowerCase();
    if (!candidate) continue;
    if (candidate === key) { exact = p; break; }
    if (candidate.includes(key) || key.includes(candidate)) {
      if (!partial || count(p.userTurns) > count(partial.userTurns)) partial = p;
    }
  }
  const hit = exact || partial;
  return hit ? {
    turns: count(hit.userTurns), assistantMessages: count(hit.assistantMessages),
    toolActions: count(hit.toolActions), sessions: count(hit.sessions),
  } : null;
}

function normalizeDossier(dossier, year, activity) {
  if (!isObject(dossier) || !Array.isArray(dossier.projectCards) || !Array.isArray(dossier.monthCards)) return null;
  const projects = Array.isArray(activity?.projects) ? activity.projects : [];
  const projectCards = dossier.projectCards.filter(isObject).map((card, order) => ({
    project: projectName(card.project),
    dateRange: clipText(card.dateRange, 40),
    whatBuilt: clipText(card.whatBuilt, 240),
    hardProblems: clipText(card.hardProblems, 180),
    evolution: clipText(card.evolution, 200),
    personalityAndObsession: clipText(card.personalityAndObsession, 200),
    notableMoments: Array.isArray(card.notableMoments)
      ? card.notableMoments.slice(0, 2).map(item => clipText(item, 140)).filter(Boolean) : [],
    activity: matchProject(card.project, projects), order,
  })).filter(card => card.project);
  projectCards.sort((a, b) => {
    const score = card => card.activity ? card.activity.turns * 2 + card.activity.toolActions / 20 + card.activity.sessions * 3 : -1;
    return score(b) - score(a) || a.order - b.order;
  });
  const monthCards = dossier.monthCards.filter(isObject).map(card => {
    const month = clipText(card.month, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
    const index = Number(month.slice(5, 7)) - 1;
    const stats = activity && month.startsWith(String(year) + '-') ? activity.monthly[index] : null;
    return {
      month,
      itemCount: count(card.itemCount),
      focusThemes: Array.isArray(card.focusThemes)
        ? card.focusThemes.slice(0, 4).map(item => clipText(item, 40)).filter(Boolean) : [],
      workLifeShift: clipText(card.workLifeShift, 180),
      moodAndRhythm: clipText(card.moodAndRhythm, 180),
      blindSpotsOrTensions: clipText(card.blindSpotsOrTensions, 180),
      narrativeSummary: clipText(card.narrativeSummary, 280),
      activity: stats ? {
        turns: stats.userTurns, assistantMessages: stats.assistantMessages,
        toolActions: stats.toolActions, sessions: stats.sessions,
      } : null,
    };
  }).filter(Boolean).sort((a, b) => a.month.localeCompare(b.month));
  if (!projectCards.length && !monthCards.length) return null;
  const coverage = isObject(dossier.coverage) ? {
    totalProjects: count(dossier.coverage.totalProjects),
    totalItems: count(dossier.coverage.totalItems),
    activeMonths: Array.isArray(dossier.coverage.activeMonths)
      ? dossier.coverage.activeMonths.filter(m => typeof m === 'string' && /^\d{4}-\d{2}$/.test(m)).slice(0, 12) : [],
  } : { totalProjects: projectCards.length, totalItems: 0, activeMonths: [] };
  return {
    totalProjects: projectCards.length,
    coverage, projectCards, monthCards,
  };
}

function normalizePortrait(raw) {
  if (!isObject(raw)) return null;
  const archetypes = (Array.isArray(raw.archetypes) ? raw.archetypes : []).filter(isObject).slice(0, 3).map(item => ({
    id: clipText(item.id, 32),
    titleZh: clipText(item.titleZh, 40), titleEn: clipText(item.titleEn, 60),
    taglineZh: clipText(item.taglineZh, 140), taglineEn: clipText(item.taglineEn, 160),
    evidenceZh: clipText(item.evidenceZh, 160), evidenceEn: clipText(item.evidenceEn, 180),
  }));
  const keywords = (Array.isArray(raw.keywords) ? raw.keywords : []).filter(isObject).slice(0, 12).map(item => ({
    label: clipText(item.label, 32), kind: item.kind === 'project' ? 'project' : 'theme',
    count: count(item.count), weight: Math.max(1, Math.min(5, count(item.weight) || 1)),
  })).filter(item => item.label);
  const rhythmTimeline = (Array.isArray(raw.rhythmTimeline) ? raw.rhythmTimeline : []).filter(isObject).slice(0, 12).map(item => ({
    month: clipText(item.month, 7), itemCount: count(item.itemCount),
    focusThemes: (Array.isArray(item.focusThemes) ? item.focusThemes : []).slice(0, 4).map(x => clipText(x, 40)).filter(Boolean),
    narrativeSummary: clipText(item.narrativeSummary, 200),
  })).filter(item => /^\d{4}-\d{2}$/.test(item.month));
  if (!archetypes.length && !keywords.length && !rhythmTimeline.length) return null;
  return { archetypes, keywords, rhythmTimeline };
}

async function resolveUsage(activity, year, timeZone) {
  const fallback = () => summarizeLocalUsage(activity, { year, timeZone });
  try {
    if (process.env.NEON_RECAP_USAGE === 'local') return fallback();
    const dir = process.env.NEON_RECAP_MAGPIE_DIR;
    const usage = dir
      ? await loadMagpieUsage({ year, timeZone, magpieDir: dir, runCli: async () => '' })
      : await loadMagpieUsage({ year, timeZone, home: os.homedir() });
    if (usage && usage.available) return usage;
  } catch { /* Fall back to local session records. */ }
  return fallback();
}

export function mergeRecapActivity(base, { activity, dossier, usage, corpus } = {}) {
  const year = base.year;
  const clean = normalizeActivity(activity, year);
  if (!clean) return base;
  const timeZone = validZone(activity.timeZone) ? activity.timeZone : base.timeZone;
  const totals = clean.totals;
  const monthly = clean.monthly.map(m => ({
    month: m.month,
    messages: m.userTurns + m.assistantMessages,
    turns: m.userTurns,
    assistantMessages: m.assistantMessages,
    toolActions: m.toolActions,
    sessions: m.sessions,
  }));
  const clients = clean.sources.map(source => ({
    client: source.source, messages: source.messages, turns: source.userTurns,
    assistantMessages: source.assistantMessages, toolActions: source.toolActions, sessions: source.sessions,
  })).sort((a, b) => b.messages - a.messages || a.client.localeCompare(b.client));
  const busiestMonth = monthly.reduce((best, bucket) => bucket.messages > (best?.messages ?? 0) ? bucket : best, null);
  const sumHours = start => sum(clean.hourly.slice(start, start + 6));
  const periods = { night: sumHours(0), morning: sumHours(6), afternoon: sumHours(12), evening: sumHours(18) };
  const projects = (Array.isArray(activity.projects) ? activity.projects : []).filter(isObject).map(p => ({
    project: clipText(p.project, 60),
    sessions: count(p.sessions), turns: count(p.userTurns), assistantMessages: count(p.assistantMessages),
    toolActions: count(p.toolActions),
    sources: (Array.isArray(p.sources) ? p.sources : []).map(s => Array.isArray(s) ? s[0] : s)
      .filter(s => typeof s === 'string' && s.trim()).filter((s, i, list) => list.indexOf(s) === i)
      .slice(0, 4).map(s => clipText(s, 40)).filter(Boolean),
  })).filter(p => p.sessions || p.turns || p.assistantMessages || p.toolActions)
    .sort((a, b) => b.turns - a.turns || b.toolActions - a.toolActions || b.sessions - a.sessions)
    .slice(0, 12);
  const titles = (Array.isArray(activity.titles) ? activity.titles : []).filter(isObject).map(t => ({
    source: clipText(t.source, 40), title: clipText(t.title, 120),
    timestamp: Number.isFinite(t.timestamp) ? Math.round(t.timestamp) : 0,
  })).filter(t => t.title).sort((a, b) => b.timestamp - a.timestamp).slice(0, 12);
  const normalizedDossier = normalizeDossier(dossier, year, activity);
  let portrait = null;
  try {
    portrait = normalizePortrait(buildPortraitSummary(corpus ?? {}, dossier ?? {}));
  } catch { portrait = null; }
  return {
    ...base, timeZone,
    sampled: false, hoursUnavailable: false, clientsUnavailable: false, conversationsUnavailable: false,
    totalConversations: totals.sessions, estimatedConversations: false,
    totalMessages: totals.userTurns + totals.assistantMessages, totalTurns: totals.userTurns,
    totalCharacters: totals.totalCharacters, activeDays: totals.activeDays, longestStreak: totals.longestStreak,
    hourly: clean.hourly, monthly, clients, topClient: clients[0] ?? null, busiestMonth,
    nightOwlIndex: totals.userTurns ? 100 * periods.night / totals.userTurns : 0, periods,
    assistantMessages: totals.assistantMessages, toolActions: totals.toolActions,
    sessions: totals.sessions, backgroundSessions: totals.backgroundSessions,
    subagentSessions: totals.subagentSessions, projects, titles,
    tokenUsage: normalizeUsage(usage, clean, year, timeZone),
    dossier: normalizedDossier, portrait,
  };
}

function rows(corpus) {
  if (Array.isArray(corpus.messages)) return corpus.messages;
  // The same prompts occur in both indexes. Never concatenate them.
  if (object(corpus.byMonth)) {
    const months = Object.values(corpus.byMonth);
    if (!months.every(Array.isArray)) throw Error();
    if (months.some(group=>group.length) || !Array.isArray(corpus.projects)) return months.flat();
  }
  if (Array.isArray(corpus.projects)) {
    return corpus.projects.flatMap(group => {
      if (!Array.isArray(group?.items)) throw Error();
      return group.items.map(item=>({...item,project:group.project}));
    });
  }
  if (object(corpus.byMonth)) return [];
  throw Error();
}

export function fromCorpus(corpus, markdown = '', locale = 'en') {
  if (!object(corpus) || !Number.isInteger(corpus.year)) throw Error();
  const messages = [];
  let missingHours = false, missingClients = false, missingGroups = false;
  let invalid = 0, outsideYear = 0;
  for (const item of rows(corpus)) {
    if (!object(item) || (item.kind && !['prompt','message','user','assistant'].includes(item.kind))) continue;
    const role = item.role ?? (item.kind === 'assistant' ? 'assistant' : 'user');
    if (!['user','assistant'].includes(role)) continue;
    let timestamp = item.timestamp ?? item.date;
    let dateOnly = false;
    if (typeof timestamp === 'string') {
      timestamp = timestamp.trim().replace(/^(\d{4}-\d\d-\d\d) /,'$1T');
      if (/^\d{4}-\d\d-\d\d$/.test(timestamp)) {
        // Use a UTC civil date for days/streaks. Drop the hourly series below.
        dateOnly = true;
        timestamp += 'T00:00:00Z';
      } else if (/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?$/.test(timestamp)) timestamp += 'Z';
    }
    // Only valid, in-year records determine which charts can be shown.
    timestamp = instant(timestamp);
    if (!Number.isFinite(timestamp) || (item.length == null ? typeof item.text !== 'string' :
        !Number.isSafeInteger(item.length) || item.length < 0)) { invalid++; continue; }
    if (new Date(timestamp).getUTCFullYear() !== corpus.year) { outsideYear++; continue; }
    const client = [item.client,item.source].find(value=>typeof value === 'string' && value.trim());
    if (role === 'user' && dateOnly) missingHours = true;
    if (!client) missingClients = true;
    const grouped = [item.project,item.conversationId].some(value=>
      Number.isSafeInteger(value) || (typeof value === 'string' && value.trim()));
    if (!grouped) missingGroups = true;
    messages.push({timestamp,role,client:client || 'unattributed',project:item.project,
      conversationId:item.conversationId,text:item.text,length:item.length});
  }
  const letter = extractLetter(markdown);
  const stats = buildRecapStats(messages,{year:corpus.year,locale,letter});
  stats.skipped.invalid += invalid;
  stats.skipped.outsideYear += outsideYear;
  stats.sampled = !Array.isArray(corpus.messages) || corpus.sampled === true ||
    (Number.isSafeInteger(corpus.totalItems) && corpus.totalItems > corpus.messages.length);
  stats.annualTheme = letter?.theme || null;
  stats.letterQuotes = letter?.quotes ?? [];
  if (missingHours) {
    stats.hoursUnavailable = true;
    stats.hourly.fill(0);
    stats.nightOwlIndex = stats.periods = null;
    for (const q of [stats.firstQuestion,stats.lastQuestion]) if (q) q.timestamp = q.timestamp.slice(0,10);
  }
  if (missingClients) {
    stats.clientsUnavailable = true;
    stats.clients = [];
    stats.topClient = null;
  }
  if (missingGroups) {
    stats.conversationsUnavailable = true;
    stats.totalConversations = 0;
  }
  return stats;
}

async function metadata(file, max) {
  try {
    if (await fs.realpath(file) !== file) throw Error();
    const info = await fs.stat(file);
    if (!info.isFile() || info.size > max) throw Error();
    return {file,stamp:[info.size,info.mtimeMs,info.ctimeMs]};
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function load(root, language) {
  const target = path.join(root,'data','stats.json');
  const read = file=>fs.readFile(file,'utf8');
  const previous = await metadata(target,MiB);
  const saved = previous && JSON.parse(await read(target));
  if (previous && !object(saved)) throw Error();
  if (previous && saved.generator !== generator && !legacyGenerators.has(saved.generator)) return saved;
  const manual = await metadata(path.join(root,'stats.json'),MiB);
  if (manual) {
    const value = JSON.parse(await read(manual.file));
    if (!object(value)) throw Error();
    return value;
  }
  const source = await metadata(path.join(root,'data','full-corpus.json'),128 * MiB);
  if (!source) return null;
  const locale = ['zh','zh-CN','zh-TW'].includes(language) ? language : 'en';
  const cachedYear = saved?.generator === generator && JSON.stringify(saved.scan) === JSON.stringify(source.stamp) ? saved.year : null;
  const corpus = cachedYear ? null : JSON.parse(await read(source.file));
  const selectedYear = cachedYear ?? corpus.year;
  if (!Number.isInteger(selectedYear) || selectedYear < 1000 || selectedYear > 9999) throw Error();
  const variants = locale === 'en' ? ['-en','','-zh'] : ['-zh','','-en'];
  let letter, variant;
  for (const suffix of variants) {
    letter = await metadata(path.join(root,'reports','letter-' + selectedYear + suffix + '.md'),2 * MiB);
    if (letter) { variant = suffix; break; }
  }
  const activityMeta = await metadata(path.join(root,'data','recap-activity.json'),16 * MiB);
  const dossierMeta = await metadata(path.join(root,'data','memory-dossier-' + selectedYear + '.json'),8 * MiB);
  const usageDay = activityMeta ? new Date().toISOString().slice(0,10) : null;
  const usageMode = activityMeta ? (process.env.NEON_RECAP_USAGE || (process.env.NEON_RECAP_MAGPIE_DIR ? 'dir' : 'auto')) : null;
  const letterStamp = JSON.stringify([locale,variant,letter?.stamp]);
  const sourceStamp = JSON.stringify([locale,variant,letter?.stamp,activityMeta?.stamp ?? null,dossierMeta?.stamp ?? null,usageDay,usageMode]);
  if (cachedYear && saved.sourceStamp === sourceStamp) return saved;
  const corpusValue = corpus ?? JSON.parse(await read(source.file));
  let activity = null, dossier = null, usage = null;
  if (activityMeta) {
    try {
      activity = JSON.parse(await read(activityMeta.file));
      if (!normalizeActivity(activity, selectedYear)) activity = null;
    } catch { activity = null; }
  }
  if (dossierMeta) {
    try { dossier = JSON.parse(await read(dossierMeta.file)); } catch { dossier = null; }
  }
  if (activity) usage = await resolveUsage(activity, selectedYear, validZone(activity.timeZone) ? activity.timeZone : 'UTC');
  const stats = fromCorpus(corpusValue,letter ? await read(letter.file) : '',locale);
  const merged = activity ? mergeRecapActivity(stats,{ activity, dossier, usage, corpus:corpusValue }) : stats;
  const output = {...merged,generator,scan:source.stamp,letterStamp,sourceStamp,
    activityStamp:activityMeta?.stamp ?? null,dossierStamp:dossierMeta?.stamp ?? null};
  const json = JSON.stringify(output);
  if (Buffer.byteLength(json) > MiB) throw Error();
  const temp = target + '.' + randomUUID();
  try {
    await fs.writeFile(temp,json,{flag:'wx',mode:0o600});
    // Refuse a mixed snapshot if another scan or a manual export won the race.
    const same = async (file, max, old) => JSON.stringify((await metadata(file,max))?.stamp) === JSON.stringify(old?.stamp);
    if (!await same(target,MiB,previous) || !await same(source.file,128*MiB,source) ||
        (letter && !await same(letter.file,2*MiB,letter))) throw Error();
    await fs.rename(temp,target);
  } finally { await fs.unlink(temp).catch(()=>{}); }
  return output;
}

// Serialize publication even when two local tabs open together.
let queue = Promise.resolve();
export function loadRecapStats(root, language = 'en') {
  const result = queue.then(()=>load(root,language)).catch(()=>{ throw Error('recap_input'); });
  queue = result.then(()=>{},()=>{});
  return result;
}

// Single-flight background rebuild per workspace and language. The route can
// return 202 while this runs, so the page never falls back to demo data.
const jobs = new Map();
export function startRecapStats(root, language = 'en') {
  const key = root + '\0' + language;
  if (jobs.has(key)) return jobs.get(key);
  const job = loadRecapStats(root, language).finally(() => {
    if (jobs.get(key) === job) jobs.delete(key);
  });
  jobs.set(key, job);
  return job;
}
