// Slim, dependency-free port of src/portrait.ts for the recap player.
// Builds displayable keywords, archetypes and curiosity specimens from the
// existing corpus + dossier cards. All strings are trimmed before projection.

const UUID_RE = /^(agent-)?[0-9a-f]{8}-[0-9a-f-]{12,}$/i;
const BANNED = new Set([
  'claude', 'claude code', 'codex', 'cursor', 'opencode', 'devin', 'trae', 'trae cn',
  'gemini', 'qoder', 'workbuddy', 'grok', 'chatgpt', 'antigravity', 'kiro', 'zcode',
  'mimocode', 'openbot', 'lobehub', 'codearts', 'pi', 'qwen', 'phanthy', 'openai',
  'anthropic', 'deepseek', 'llm', 'mcp', 'api', '项目', '功能', '问题', '测试', '修复',
  '优化', '开发', '系统', '代码', '工具', '模型', 'agent', 'ai', 'todo', 'temp', 'test',
]);

export function cleanKeyword(raw) {
  if (typeof raw !== 'string') return '';
  const s = raw.trim();
  if (!s || s.length < 2 || s.length > 24) return '';
  if (UUID_RE.test(s) || /^\d+$/.test(s) || BANNED.has(s.toLowerCase())) return '';
  if (/^(https?:|\/|~\/)/.test(s)) return '';
  return s;
}

function themeTokens(theme) {
  if (typeof theme !== 'string') return [];
  const cleaned = theme.replace(/[（(][^）)]{0,40}[）)]/g, '').replace(/[：:；;，,。.!！?？]/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= 14 && !cleaned.includes('与') && !cleaned.includes('及')) {
    return cleanKeyword(cleaned) ? [cleaned] : [];
  }
  return cleaned.split(/[\s与及、/|+]+/).map(t => t.trim())
    .filter(t => t.length >= 2 && t.length <= 14 && cleanKeyword(t)).slice(0, 3);
}

function buildKeywords(corpus, dossier) {
  const projects = new Map(), themes = new Map();
  for (const p of corpus?.projects || []) {
    const label = cleanKeyword(p?.project);
    if (!label) continue;
    const key = label.toLowerCase();
    const count = Math.max(1, Number(p.itemCount || p.items?.length || 1));
    const prev = projects.get(key);
    if (prev) { prev.count += count; prev.score += count; }
    else projects.set(key, { label, count, score: count });
  }
  for (const m of dossier?.monthCards || []) {
    for (const raw of m?.focusThemes || []) {
      for (const token of themeTokens(raw)) {
        const key = token.toLowerCase();
        if (projects.has(key)) { projects.get(key).score += 18; continue; }
        const prev = themes.get(key);
        if (prev) { prev.count += 1; prev.score += 15; }
        else themes.set(key, { label: token, count: 1, score: 15 });
      }
    }
  }
  const topProjects = [...projects.values()].sort((a, b) => b.score - a.score).slice(0, 14)
    .map(x => ({ ...x, kind: 'project' }));
  const topThemes = [...themes.values()].sort((a, b) => b.score - a.score).slice(0, 12)
    .map(x => ({ ...x, kind: 'theme' }));
  const combined = [...topProjects, ...topThemes].slice(0, 24);
  if (!combined.length) return [];
  const max = Math.max(...combined.map(x => x.score)), min = Math.min(...combined.map(x => x.score));
  const span = Math.max(1, max - min);
  return combined.map(item => ({
    label: item.label, count: item.count, kind: item.kind,
    weight: Math.max(1, Math.min(5, Math.round(1 + (item.score - min) / span * 4))),
  }));
}

const ARCHETYPES = [
  { id: 'civic-builder', re: /城|政务|巡查|12345|高层|治理|CRM|线索|获客|平台|架构|流程|civic|patrol/i,
    titleZh: '秩序筑城者', titleEn: 'The Civic Architect',
    taglineZh: '总想把现实里最琐碎复杂的难题，理成清晰可运行的秩序。',
    taglineEn: 'You turn messy, real-world friction into systems that quietly hold together.' },
  { id: 'aesthetic-craft', re: /UI|界面|设计|排版|字体|美学|手写|信纸|视觉|动效|质感|模板|审美|brand|design|letter/i,
    titleZh: '器物美学家', titleEn: 'The Craft Perfectionist',
    taglineZh: '哪怕只给自己看的界面，也拒绝将就与廉价感。',
    taglineEn: 'Even on tools meant only for yourself, you refuse to settle for rough edges.' },
  { id: 'story-sound-poet', re: /音乐|歌曲|分轨|谱|音频|suno|stem|music|视频|短片|剧本|分镜|赋|诗|历史|叙事|创作|电影|过年/i,
    titleZh: '声影采集者', titleEn: 'The Story & Sound Collector',
    taglineZh: '在代码与工程的间隙，始终替情绪、音乐与故事留着一盏灯。',
    taglineEn: 'Between engineering sprints, you always keep a lamp lit for sound, cinema, and memory.' },
  { id: 'midnight-tinkerer', re: /NAS|手机|手表|硬件|本地|私有|部署|自动化|脚本|开源|实验|终端|Cli|docker|sync|backup/i,
    titleZh: '深夜探路人', titleEn: 'The Midnight Tinkerer',
    taglineZh: '好奇心从不止步于白天的工作清单，总在折腾中摸索新边界。',
    taglineEn: 'Curiosity rarely clocks out for you; you learn fastest by taking things apart late at night.' },
  { id: 'self-observer', re: /疲惫|焦虑|放手|信任|平衡|休息|执念|反思|盲点|完美|节奏|切换|生活|自我/i,
    titleZh: '清醒的赶路人', titleEn: 'The Candid Self-Observer',
    taglineZh: '一边全速狂奔，一边始终在问自己：这件事真正值得吗？',
    taglineEn: 'You sprint hard, yet still pause to ask whether the race itself still rings true.' },
];

function buildArchetypes(projectCards, monthCards) {
  const scored = ARCHETYPES.map(spec => {
    const projects = [], months = new Set();
    let score = 0;
    for (const card of projectCards) {
      const hay = `${card.project || ''} ${card.whatBuilt || ''} ${card.hardProblems || ''} ${card.personalityAndObsession || ''} ${(card.notableMoments || []).join(' ')}`;
      if (spec.re.test(hay)) {
        score += 2;
        const name = cleanKeyword(card.project);
        if (name && projects.length < 4) projects.push(name);
        for (const m of String(card.dateRange || '').match(/\d{4}-\d{2}/g) || []) months.add(m);
      }
    }
    for (const m of monthCards) {
      const hay = `${(m.focusThemes || []).join(' ')} ${(m.diverseQuestions || []).join(' ')} ${m.workLifeShift || ''} ${m.moodAndRhythm || ''} ${m.blindSpotsOrTensions || ''}`;
      if (spec.re.test(hay)) { score += 1; months.add(m.month); }
    }
    return { spec, score, projects, months: [...months].sort() };
  }).filter(x => x.score > 0 && x.projects.length > 0).sort((a, b) => b.score - a.score);
  const picked = scored.slice(0, 4);
  if (picked.length < 3 && projectCards.length > 0) {
    const ids = new Set(picked.map(x => x.spec.id));
    const fallback = projectCards.map(p => cleanKeyword(p.project)).filter(Boolean).slice(0, 3);
    for (const spec of ARCHETYPES) {
      if (picked.length >= 3) break;
      if (ids.has(spec.id)) continue;
      picked.push({ spec, score: 1, projects: fallback, months: monthCards.map(m => m.month) });
    }
  }
  const clip = (s, n = 120) => Array.from(String(s || '').replace(/\s+/g, ' ').trim()).slice(0, n).join('');
  return picked.map(({ spec, projects, months }) => ({
    id: spec.id, titleZh: spec.titleZh, titleEn: spec.titleEn,
    taglineZh: spec.taglineZh, taglineEn: spec.taglineEn,
    evidenceZh: clip(`围绕 ${projects.slice(0, 3).join('、')}${months.length ? `（横跨 ${months[0]} 至 ${months[months.length - 1]}）` : ''}，留下了持续投入的痕迹。`, 140),
    evidenceEn: clip(`Across ${projects.slice(0, 3).join(', ')}${months.length ? ` (${months[0]} to ${months[months.length - 1]})` : ''}, you kept returning to the same threads.`, 140),
  }));
}

function isVividQuestion(text) {
  const s = typeof text === 'string' ? text.trim() : '';
  if (s.length < 10 || s.length > 180) return false;
  if (/^(看看这个项目|帮我看看这个项目|有什么好的修改建议|帮我检查|继续|修复这个|运行一下|提交代码|测试一下|这个怎么用|解释一下这段|请帮我看看)/.test(s)) return false;
  if (/\[REDACTED\]|\[PHONE\]/.test(s)) return false;
  return true;
}

function buildCuriosity(monthCards) {
  const seen = new Set(), specimens = [];
  const buckets = monthCards.map(card => ({
    month: card.month,
    themes: card.focusThemes || [],
    candidates: (card.diverseQuestions || []).map(q => String(q).replace(/^[-·•\s]+/, '').trim()).filter(isVividQuestion),
  }));
  let round = 0;
  while (specimens.length < 12 && round < 8) {
    let added = false;
    for (const b of buckets) {
      if (specimens.length >= 12) break;
      const q = b.candidates[round];
      if (!q) continue;
      const norm = q.toLowerCase().replace(/[\s，。！？,.!?]/g, '');
      if (seen.has(norm)) continue;
      seen.add(norm);
      specimens.push({ month: b.month, question: Array.from(q).slice(0, 96).join(''), theme: String(b.themes[0] || '').slice(0, 12) });
      added = true;
    }
    if (!added) break;
    round += 1;
  }
  return specimens;
}

export function buildPortraitSummary(corpus, dossier) {
  const projectCards = dossier?.projectCards || [];
  const monthCards = [...(dossier?.monthCards || [])].sort((a, b) => String(a.month).localeCompare(String(b.month)));
  return {
    keywords: buildKeywords(corpus, dossier).slice(0, 12),
    archetypes: buildArchetypes(projectCards, monthCards),
    curiosityCabinet: buildCuriosity(monthCards),
    rhythmTimeline: monthCards.map(m => ({
      month: m.month, itemCount: Number(m.itemCount || 0),
      focusThemes: (m.focusThemes || []).slice(0, 5),
      narrativeSummary: String(m.narrativeSummary || '').slice(0, 200),
    })),
  };
}
