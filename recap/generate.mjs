// Adapt the local scan schema from src/letter-prompt.ts. Never log source
// records, filenames supplied by a client, parser errors or letter contents.
import { promises as fs } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { buildRecapStats, instant } from './stats.mjs';

const generator = 'neon-recap-scan-v1';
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
  if (previous && saved.generator !== generator) return saved;
  const manual = await metadata(path.join(root,'stats.json'),MiB);
  if (manual) {
    const value = JSON.parse(await read(manual.file));
    if (!object(value)) throw Error();
    return value;
  }
  const source = await metadata(path.join(root,'data','full-corpus.json'),128 * MiB);
  if (!source) return null;
  const locale = ['zh','zh-CN','zh-TW'].includes(language) ? language : 'en';
  const year = saved?.generator === generator && JSON.stringify(saved.scan) === JSON.stringify(source.stamp) ? saved.year : null;
  const corpus = year ? null : JSON.parse(await read(source.file));
  const selectedYear = year ?? corpus.year;
  if (!Number.isInteger(selectedYear) || selectedYear < 1000 || selectedYear > 9999) throw Error();
  const variants = locale === 'en' ? ['-en','','-zh'] : ['-zh','','-en'];
  let letter, variant;
  for (const suffix of variants) {
    letter = await metadata(path.join(root,'reports','letter-' + selectedYear + suffix + '.md'),2 * MiB);
    if (letter) { variant = suffix; break; }
  }
  const stamp = JSON.stringify([locale,variant,letter?.stamp]);
  if (year && saved.letterStamp === stamp) return saved;
  const stats = fromCorpus(corpus ?? JSON.parse(await read(source.file)),letter ? await read(letter.file) : '',locale);
  const output = {...stats,generator,scan:source.stamp,letterStamp:stamp};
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
