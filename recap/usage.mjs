// Token usage aggregation for the Year-in-AI recap. Pure ESM, no dependencies.
// Primary source: the local Magpie usage ledger (CLI CSV export or ledger files).
// Fallback: token fields read from local session records (incomplete coverage).
import { promises as fs, readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const ALIAS_SEGMENTS = new Set([
  'group', 'magpie', 'opencode', 'openrouter', 'auto', 'proxy', 'router', 'gateway',
  'all', 'default', 'aggregator', 'relay', 'custom',
]);

/** Normalize a raw model id into a displayable model family. Proxy aliases return null. */
export function normalizeModel(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim().toLowerCase();
  if (!s) return null;
  const parts = s.split('/').filter(Boolean).map(part => part.trim());
  const meaningful = [];
  for (const part of parts) {
    if (!part) continue;
    if (ALIAS_SEGMENTS.has(part) || part.startsWith('all-')) continue;
    meaningful.push(part);
  }
  if (!meaningful.length) return null;
  s = meaningful[meaningful.length - 1];
  if (!s || ALIAS_SEGMENTS.has(s) || /^all-/.test(s)) return null;
  s = s.replace(/^(?:opencode-zen|anthropic|openai|google|zhipu|zai|xai|moonshot|qwen)[-_:]/, '');
  const rules = [
    [/^(?:sn|sg)[-_]deepseek/, 'deepseek-v4.1-flash'],
    [/^v4[.\-]1[-_]?flash(?:[-_](?:max|free|\d{3,4}))*$/, 'deepseek-v4.1-flash'],
    [/^deepseek[-_]?v4[.\-]1[-_]?flash(?:[-_](?:max|free|\d{3,4}))*$/, 'deepseek-v4.1-flash'],
    [/^deepseek[-_]?flash(?:[-_](?:max|free|\d{3,4}))*$/, 'deepseek-v4.1-flash'],
    [/^deepseek[-_]?v4[.\-]1[-_]?flash/, 'deepseek-v4.1-flash'],
    [/^big[-_]?pickle$/, 'big-pickle'],
    [/^swe[-_]?2(?:[.\-].*)?$/, 'swe-2'],
    [/^swe[-_]?2[-_]?1$/, 'swe-2'],
    [/^gpt[-_]?6[.\-]3[-_]?astra(?:[.\-].*)?$/, 'gpt-6.3-astra'],
    [/^gpt[-_]?6[.\-]1[-_]?sol(?:[.\-].*)?$/, 'gpt-6.1-sol'],
    [/^gpt[-_]?6[.\-]2[-_]?sol(?:[.\-].*)?$/, 'gpt-6.2-sol'],
    [/^claude[-_]?opus[-_]?5[.\-]5(?:[.\-].*)?$/, 'claude-opus-5.5'],
    [/^claude[-_]?fable[-_]?5(?:[.\-].*)?$/, 'claude-fable-5'],
    [/^claude[-_]?sonnet[-_]?5(?:[.\-].*)?$/, 'claude-sonnet-5'],
    [/^minimax[-_]?m4(?:[.\-].*)?$/, 'minimax-m4'],
    [/^gemini[-_]?4[-_]?neon(?:[.\-].*)?$/, 'gemini-4-neon'],
    [/^muse[-_]?ember[-_]?1[.\-]1(?:[-_]free)?$/, 'muse-ember-1.1-free'],
    [/^glm[-_]?5[.\-]2$/, 'glm-5.2'],
    [/^hy4[-_]?free$/, 'hy4-free'],
  ];
  for (const [re, family] of rules) if (re.test(s)) return family;
  s = s.replace(/[-_](?:free|latest|preview)$/i, '').replace(/-\d{4}$/, '');
  if (!s || s.length > 48 || /^(?:auto|unknown|none)$/.test(s)) return null;
  return s;
}

const CLIENT_LABELS = {
  claude: 'Claude Code', 'claude-code': 'Claude Code', claude_code: 'Claude Code',
  'claude-desktop': 'Claude Desktop', codex: 'Codex', devin: 'Devin CLI',
  workbuddy: 'WorkBuddy', zcode: 'ZCode', mimocode: 'MimoCode', 'minimax-code': 'MiniMax Code',
  minimax: 'MiniMax Code', antigravity: 'Antigravity', agy: 'Antigravity CLI',
  cursor: 'Cursor', dsh: 'DeepSeek Harness', pi: 'Pi', mirasim: 'Mirasim',
  opencode: 'OpenCode', codearts: 'CodeArts', qoder: 'Qoder', 'qoder-cn': 'Qoder CN',
  qwen: 'Qwen Code', kiro: 'Kiro', grok: 'Grok CLI', phanthy: 'Phanthy Code',
  openbot: 'OpenBot', lobehub: 'LobeHub', 't3code': 'T3 Code', 't3-code': 'T3 Code',
  gemini: 'Gemini CLI', 'gemini-cli': 'Gemini CLI',
};

export function clientLabel(raw) {
  const key = (typeof raw === 'string' ? raw : '').trim().toLowerCase();
  if (!key) return 'Unknown';
  if (CLIENT_LABELS[key]) return CLIENT_LABELS[key];
  if (ALIAS_SEGMENTS.has(key) || key.startsWith('all-')) return 'Other';
  return key.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).slice(0, 32);
}

const num = value => {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
  if (typeof value === 'string') {
    const n = Number(value.replace(/[,_\s]/g, ''));
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  }
  return 0;
};

const formatters = new Map();
function localParts(ms, timeZone) {
  const date = new Date(ms);
  if (!Number.isFinite(date.getTime())) return null;
  if (!timeZone) return { year: date.getFullYear(), month: date.getMonth() + 1 };
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: 'numeric' });
    formatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(date);
  const pick = name => Number(parts.find(p => p.type === name)?.value);
  return { year: pick('year'), month: pick('month') };
}

function parseTime(value) {
  if (typeof value === 'number') return value > 1e11 ? value : value > 1e8 ? value * 1000 : NaN;
  if (typeof value !== 'string') return NaN;
  const s = value.trim();
  if (!s) return NaN;
  if (/^\d+$/.test(s)) return parseTime(Number(s));
  const ms = Date.parse(s.includes('T') ? s : s.replace(' ', 'T'));
  return Number.isFinite(ms) ? ms : NaN;
}

export function rowFromRecord(record) {
  if (!record || typeof record !== 'object') return null;
  const t = record.t ?? record.time ?? record.timestamp ?? record.date ?? record.day;
  const ms = parseTime(t);
  if (!Number.isFinite(ms)) return null;
  return {
    ms,
    agent: String(record.agent ?? record.client ?? record.tool ?? record.source ?? '').trim(),
    model: String(record.model ?? '').trim(),
    input: num(record.in ?? record.input ?? record.input_tokens ?? record.prompt_tokens),
    output: num(record.out ?? record.output ?? record.output_tokens ?? record.completion_tokens),
    cacheRead: num(record.cache_read ?? record.cacheRead ?? record.cache_read_tokens ?? record.cached_tokens),
    cacheWrite: num(record.cache_write ?? record.cacheWrite ?? record.cache_write_tokens),
    reasoning: num(record.reasoning ?? record.reasoning_tokens),
    status: num(record.status),
  };
}

/** Tolerant CSV parser for magpie usage --csv all exports. */
export function parseUsageCsv(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 2) return [];
  const split = line => {
    const out = [];
    let cur = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cur += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map(v => v.trim());
  };
  const header = split(lines[0]).map(h => h.toLowerCase().replace(/\s+/g, '_'));
  const find = (...names) => header.findIndex(h => names.includes(h));
  const index = {
    t: find('t', 'time', 'timestamp', 'date', 'day'),
    agent: find('agent', 'client', 'tool', 'app'),
    model: find('model', 'model_id', 'modelid'),
    input: find('in', 'input', 'input_tokens', 'prompt_tokens'),
    output: find('out', 'output', 'output_tokens', 'completion_tokens'),
    cacheRead: find('cache_read', 'cache_read_tokens', 'cacheread', 'cached_tokens'),
    cacheWrite: find('cache_write', 'cache_write_tokens', 'cachewrite'),
    reasoning: find('reasoning', 'reasoning_tokens'),
    status: find('status'),
  };
  if (index.t < 0) return [];
  const rows = [];
  for (const line of lines.slice(1)) {
    const cells = split(line);
    const record = {};
    for (const [key, i] of Object.entries(index)) if (i >= 0) record[key] = cells[i];
    const row = rowFromRecord(record);
    if (row) rows.push(row);
  }
  return rows;
}

export function aggregateUsage(rows, { year, timeZone } = {}) {
  const monthly = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1, total: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, fresh: 0, requests: 0,
  }));
  const byClient = new Map();
  const byModel = new Map();
  const totals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0, requests: 0 };
  for (const raw of rows) {
    const row = raw && Number.isFinite(raw.ms) ? raw : rowFromRecord(raw);
    if (!row) continue;
    const parts = localParts(row.ms, timeZone);
    if (!parts) continue;
    if (Number.isInteger(year) && parts.year !== year) continue;
    const total = row.input + row.output + row.cacheRead + row.cacheWrite;
    if (total <= 0) continue;
    const fresh = row.input + row.output;
    totals.input += row.input; totals.output += row.output;
    totals.cacheRead += row.cacheRead; totals.cacheWrite += row.cacheWrite;
    totals.reasoning += row.reasoning; totals.requests++;
    const bucket = monthly[parts.month - 1];
    bucket.input += row.input; bucket.output += row.output;
    bucket.cacheRead += row.cacheRead; bucket.cacheWrite += row.cacheWrite;
    bucket.total += total; bucket.fresh += fresh; bucket.requests++;
    const agent = row.agent.trim().toLowerCase() || '__unknown';
    const client = byClient.get(agent) ?? { key: agent, label: clientLabel(row.agent), tokens: 0, requests: 0 };
    client.tokens += total; client.requests++;
    byClient.set(agent, client);
    const family = normalizeModel(row.model) ?? '__other__';
    const model = byModel.get(family) ?? {
      key: family, label: family === '__other__' ? 'Other' : family, tokens: 0, requests: 0,
    };
    model.tokens += total; model.requests++;
    byModel.set(family, model);
  }
  const total = totals.input + totals.output + totals.cacheRead + totals.cacheWrite;
  const fresh = totals.input + totals.output;
  const compressible = totals.input + totals.cacheRead + totals.cacheWrite;
  const sortRows = (map, limit) => {
    const list = [...map.values()].sort((a, b) => b.tokens - a.tokens || a.label.localeCompare(b.label));
    if (list.length <= limit) return list;
    const top = list.slice(0, limit - 1);
    const rest = list.slice(limit - 1);
    top.push({ key: '__other__', label: 'Other', tokens: rest.reduce((n, r) => n + r.tokens, 0),
      requests: rest.reduce((n, r) => n + r.requests, 0) });
    return top;
  };
  return {
    available: total > 0,
    source: 'magpie',
    year: Number.isInteger(year) ? year : null,
    total, input: totals.input, output: totals.output,
    cacheRead: totals.cacheRead, cacheWrite: totals.cacheWrite,
    reasoning: totals.reasoning, fresh, requests: totals.requests,
    hitRate: compressible > 0 ? totals.cacheRead / compressible : 0,
    monthly, byClient: sortRows(byClient, 9), byModelFamily: sortRows(byModel, 9),
  };
}

export function summarizeLocalUsage(activity, { year, timeZone } = {}) {
  const empty = aggregateUsage([], { year, timeZone });
  const local = activity?.localUsage;
  if (!local || !local.available) {
    return { ...empty, source: 'local', available: false, byClient: [], byModelFamily: [] };
  }
  const rows = (activity.sources || []).map(source => {
    const tokens = source.tokens || {};
    const input = num(tokens.input), output = num(tokens.output),
      cacheRead = num(tokens.cacheRead), cacheWrite = num(tokens.cacheWrite);
    const total = input + output + cacheRead + cacheWrite;
    return { agent: source.source, tokens: total, requests: 0 };
  }).filter(row => row.tokens > 0).sort((a, b) => b.tokens - a.tokens);
  const monthly = Array.from({ length: 12 }, (_, i) => {
    const m = local.monthly?.[i] || {};
    const input = num(m.input), output = num(m.output),
      cacheRead = num(m.cacheRead), cacheWrite = num(m.cacheWrite);
    return { month: i + 1, input, output, cacheRead, cacheWrite,
      total: input + output + cacheRead + cacheWrite, fresh: input + output, requests: 0 };
  });
  const totals = {
    input: num(local.input), output: num(local.output),
    cacheRead: num(local.cacheRead), cacheWrite: num(local.cacheWrite),
    reasoning: num(local.reasoning),
  };
  const total = totals.input + totals.output + totals.cacheRead + totals.cacheWrite;
  const compressible = totals.input + totals.cacheRead + totals.cacheWrite;
  return {
    ...empty, source: 'local', available: total > 0,
    total, ...totals, fresh: totals.input + totals.output, requests: 0,
    hitRate: compressible > 0 ? totals.cacheRead / compressible : 0,
    monthly,
    byClient: (() => {
      const list = rows.map(row => ({ key: row.agent.toLowerCase(), label: clientLabel(row.agent), tokens: row.tokens, requests: 0 }));
      if (list.length <= 9) return list;
      const named = list.filter(row => row.label !== 'Other');
      const folded = list.filter(row => row.label === 'Other');
      const top = named.slice(0, 8), rest = named.slice(8);
      top.push({ key: '__other__', label: 'Other',
        tokens: rest.reduce((n, r) => n + r.tokens, 0) + folded.reduce((n, r) => n + r.tokens, 0), requests: 0 });
      return top;
    })(),
    byModelFamily: [],
  };
}

async function readLedgerRows(magpieDir) {
  const rows = [];
  const files = [path.join(magpieDir, 'usage.jsonl')];
  try {
    for (const entry of await fs.readdir(path.join(magpieDir, 'usage-archive'))) {
      if (/\.jsonl(?:\.gz)?$/i.test(entry)) files.push(path.join(magpieDir, 'usage-archive', entry));
    }
  } catch { /* No archive directory. */ }
  for (const file of files) {
    let text = '';
    try {
      if (file.endsWith('.gz')) text = gunzipSync(await fs.readFile(file)).toString('utf8');
      else text = await fs.readFile(file, 'utf8');
    } catch { continue; }
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        const row = rowFromRecord(JSON.parse(line));
        if (row) rows.push(row);
      } catch { /* Ignore malformed ledger lines. */ }
    }
  }
  return rows;
}

/**
 * Load Magpie usage: explicit CSV text wins, then an injected runner (for
 * magpie usage --csv all), then the local ledger files. Returns null when no
 * usable data exists so the caller can fall back to local session records.
 */
export function magpieCandidates(home = os.homedir()) {
  const list = ['magpie'];
  if (process.platform === 'darwin') {
    list.push('/Applications/magpie.app/Contents/MacOS/magpie');
    list.push(path.join(home, 'Applications', 'magpie.app', 'Contents', 'MacOS', 'magpie'));
  }
  return list;
}

function execMagpieCsv(bin, timeout) {
  return new Promise(resolve => {
    let child, timer;
    let out = '', bytes = 0, done = false;
    const finish = value => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      resolve(value);
    };
    try {
      child = spawn(bin, ['usage', '--csv', 'all'], {
        stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true,
      });
    } catch { resolve(''); return; }
    timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch { /* Already gone. */ }
      finish('');
    }, timeout);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      bytes += Buffer.byteLength(chunk, 'utf8');
      if (bytes > 256 * 1024 * 1024) {
        try { child.kill('SIGKILL'); } catch { /* Already gone. */ }
        finish('');
        return;
      }
      out += chunk;
    });
    child.on('error', () => finish(''));
    child.on('close', () => finish(out));
  });
}

/** Run `magpie usage --csv all` from PATH or the usual macOS app location. */
export async function runMagpieCsv({ home = os.homedir(), timeout = 45000 } = {}) {
  for (const bin of magpieCandidates(home)) {
    if (bin.includes('/') && !existsSync(bin)) continue;
    const output = await execMagpieCsv(bin, timeout);
    if (output.includes(',')) return output;
  }
  return '';
}

export async function loadMagpieUsage({ year, timeZone, home, magpieDir, csvText, runCli } = {}) {
  if (typeof csvText === 'string' && csvText.trim()) {
    const rows = parseUsageCsv(csvText);
    const result = aggregateUsage(rows, { year, timeZone });
    if (result.available) return result;
  }
  const runner = typeof runCli === 'function' ? runCli : () => runMagpieCsv({ home });
  if (typeof runner === 'function') {
    try {
      const output = await runner();
      if (typeof output === 'string' && output.trim()) {
        const result = aggregateUsage(parseUsageCsv(output), { year, timeZone });
        if (result.available) return result;
      }
    } catch { /* CLI not installed or failed. */ }
  }
  const dir = magpieDir || (home ? path.join(home, '.config', 'magpie') : null);
  if (!dir) return null;
  const rows = await readLedgerRows(dir);
  const result = aggregateUsage(rows, { year, timeZone });
  return result.available ? result : null;
}

export function readUsageCsvSync(file) {
  try { return parseUsageCsv(readFileSync(file, 'utf8')); } catch { return []; }
}
