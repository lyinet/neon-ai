// 2026 年度灵魂画像与好奇心标本馆分析引擎（基于 full-corpus + memory-dossier 纯结构化提炼，零工具统计、零 LLM 等待）

import type { FullCorpus, MemoryDossier, MonthMemoryCard, ProjectMemoryCard } from "./letter-prompt.js";

export interface PortraitKeyword {
  label: string;
  weight: number; // 1..5
  count: number;
  kind: "project" | "theme";
}

export interface PortraitArchetype {
  id: string;
  icon: string;
  titleZh: string;
  titleEn: string;
  taglineZh: string;
  taglineEn: string;
  evidenceZh: string;
  evidenceEn: string;
}

export interface CuriositySpecimen {
  month: string;
  question: string;
  theme: string;
}

export interface RhythmEntry {
  month: string;
  itemCount: number;
  focusThemes: string[];
  moodAndRhythm: string;
  workLifeShift: string;
  blindSpotsOrTensions: string;
  narrativeSummary: string;
}

export interface SoulPortrait {
  generatedAt: string;
  year: number;
  dateRange: { min: string; max: string };
  activeMonthsCount: number;
  totalProjects: number;
  totalItems: number;
  keywords: PortraitKeyword[];
  archetypes: PortraitArchetype[];
  curiosityCabinet: CuriositySpecimen[];
  rhythmTimeline: RhythmEntry[];
}

const UUID_RE = /^(agent-)?[0-9a-f]{8}-[0-9a-f-]{12,}$/i;

// 严格剔除工具/模型名与空泛停用词，保证灵魂画像聚焦“人在做什么与思考什么”
const BANNED_TERMS = new Set([
  "claude", "claude code", "codex", "cursor", "opencode", "devin", "trae", "trae cn",
  "gemini", "qoder", "workbuddy", "grok", "chatgpt", "antigravity", "kiro", "zcode",
  "mimocode", "openbot", "lobehub", "codearts", "pi", "qwen", "phanthy", "openai",
  "anthropic", "deepseek", "llm", "mcp", "api", "项目", "功能", "问题", "测试", "修复",
  "优化", "开发", "系统", "代码", "工具", "模型", "agent", "ai", "todo", "temp", "test",
]);

// 判断候选词是否适合作为展示关键词
function isCleanKeyword(raw: string): boolean {
  const s = raw.trim();
  if (!s || s.length < 2 || s.length > 24) return false;
  if (UUID_RE.test(s)) return false;
  if (/^\d+$/.test(s)) return false;
  if (BANNED_TERMS.has(s.toLowerCase())) return false;
  if (/^(https?:|\/|~\/)/.test(s)) return false;
  return true;
}

// 从主题短语中拆解出凝练的展示标签
function extractThemeTokens(theme: string): string[] {
  const cleaned = theme
    .replace(/[（(][^）)]{0,40}[）)]/g, "")
    .replace(/[：:；;，,。.!！?？]/g, " ")
    .trim();
  if (!cleaned) return [];
  if (cleaned.length <= 14 && !cleaned.includes("与") && !cleaned.includes("及")) {
    return isCleanKeyword(cleaned) ? [cleaned] : [];
  }
  return cleaned
    .split(/[\s与及、/|+]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && t.length <= 14 && isCleanKeyword(t))
    .slice(0, 3);
}

// 构建 Top 24 年度高频主题与项目关键词云
function buildKeywords(corpus?: FullCorpus | null, dossier?: MemoryDossier | null): PortraitKeyword[] {
  const projectMap = new Map<string, { label: string; score: number; count: number }>();
  const themeMap = new Map<string, { label: string; score: number; count: number }>();

  for (const p of corpus?.projects || []) {
    const label = (p.project || "").trim();
    if (!isCleanKeyword(label)) continue;
    const key = label.toLowerCase();
    const count = Math.max(1, Number(p.itemCount || p.items?.length || 1));
    const prev = projectMap.get(key);
    if (prev) {
      prev.count += count;
      prev.score += count;
    } else {
      projectMap.set(key, { label, score: count, count });
    }
  }

  for (const m of dossier?.monthCards || []) {
    for (const rawTheme of m.focusThemes || []) {
      for (const token of extractThemeTokens(rawTheme)) {
        const key = token.toLowerCase();
        if (projectMap.has(key)) {
          const proj = projectMap.get(key)!;
          proj.score += 18;
          continue;
        }
        const prev = themeMap.get(key);
        if (prev) {
          prev.count += 1;
          prev.score += 15;
        } else {
          themeMap.set(key, { label: token, score: 15, count: 1 });
        }
      }
    }
  }

  // 合并项目前 14 与主题前 12，控制总量 <= 24 且兼顾双维度
  const topProjects = Array.from(projectMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 14)
    .map((x) => ({ ...x, kind: "project" as const }));

  const topThemes = Array.from(themeMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map((x) => ({ ...x, kind: "theme" as const }));

  const combined = [...topProjects, ...topThemes].slice(0, 24);
  if (combined.length === 0) return [];

  const maxScore = Math.max(...combined.map((x) => x.score));
  const minScore = Math.min(...combined.map((x) => x.score));
  const span = Math.max(1, maxScore - minScore);

  return combined.map((item) => {
    const ratio = (item.score - minScore) / span;
    const weight = Math.max(1, Math.min(5, Math.round(1 + ratio * 4)));
    return {
      label: item.label,
      weight,
      count: item.count,
      kind: item.kind,
    };
  });
}

// 过滤无信息的泛化提问，判断是否为值得入藏“好奇心标本馆”的鲜活问题
function isVividQuestion(text: string): boolean {
  const s = text.trim();
  if (s.length < 10 || s.length > 180) return false;
  const genericRe = /^(看看这个项目|帮我看看这个项目|有什么好的修改建议|帮我检查|继续|修复这个|运行一下|提交代码|测试一下|这个怎么用|解释一下这段|请帮我看看)/;
  if (genericRe.test(s)) return false;
  if (/\[REDACTED\]|\[PHONE\]/.test(s)) return false;
  return true;
}

// 根据提问内容归类简短主题标签
function classifySpecimenTheme(question: string, monthThemes: string[]): string {
  if (/音乐|歌|音频|吉他|分轨|谱|suno|stem|旋律/i.test(question)) return "声音与音乐";
  if (/视频|短片|分镜|剧本|镜头|剪辑|摄影|电影|过年|回家/i.test(question)) return "影像与叙事";
  if (/设计|排版|字体|信纸|配色|审美|UI|界面|动画|海报/i.test(question)) return "审美与造物";
  if (/NAS|手机|手表|硬件|路由器|家庭|备份|网络|macOS|本地|私有/i.test(question)) return "器物与折腾";
  if (/历史|诗|赋|城市|地理|故事|书|写作|文化|哲学/i.test(question)) return "人文与漫游";
  if (/生活|情绪|焦虑|疲惫|家人|休息|旅行|饮食|健康|选择/i.test(question)) return "日常与心绪";
  return monthThemes[0] ? monthThemes[0].slice(0, 12) : "跨界灵感";
}

// 从月度卡片精选 8～12 条最具生命力的跨领域提问标本（跨月份均匀轮询）
function buildCuriosityCabinet(monthCards: MonthMemoryCard[]): CuriositySpecimen[] {
  const seen = new Set<string>();
  const buckets = monthCards.map((card) => {
    const candidates = (card.diverseQuestions || [])
      .map((q) => q.replace(/^[-·•\s]+/, "").trim())
      .filter((q) => isVividQuestion(q));
    // 优先生活、创作、人文、器物类鲜活提问
    candidates.sort((a, b) => {
      const bonus = (s: string) =>
        (/音乐|视频|故事|历史|赋|NAS|手机|手表|过年|家人|审美|信纸|诗|创作|灵感/.test(s) ? 20 : 0) +
        Math.min(12, Math.floor(s.length / 8));
      return bonus(b) - bonus(a);
    });
    return { month: card.month, themes: card.focusThemes || [], candidates };
  });

  const specimens: CuriositySpecimen[] = [];
  let round = 0;
  while (specimens.length < 12 && round < 8) {
    let addedInRound = false;
    for (const bucket of buckets) {
      if (specimens.length >= 12) break;
      const q = bucket.candidates[round];
      if (!q) continue;
      const norm = q.toLowerCase().replace(/[\s，。！？,.!?]/g, "");
      if (seen.has(norm)) continue;
      seen.add(norm);
      specimens.push({
        month: bucket.month,
        question: q,
        theme: classifySpecimenTheme(q, bucket.themes),
      });
      addedInRound = true;
    }
    if (!addedInRound) break;
    round += 1;
  }

  return specimens;
}

// 原型规则定义
interface ArchetypeSpec {
  id: string;
  icon: string;
  re: RegExp;
  titleZh: string;
  titleEn: string;
  taglineZh: string;
  taglineEn: string;
  buildEvidenceZh: (projects: string[], months: string[]) => string;
  buildEvidenceEn: (projects: string[], months: string[]) => string;
}

const ARCHETYPE_SPECS: ArchetypeSpec[] = [
  {
    id: "civic-builder",
    icon: "compass",
    re: /城|政务|巡查|12345|高层|治理|CRM|线索|获客|civic|patrol|simcity|lead|gaoceng|huoke|平台|架构|流程/i,
    titleZh: "秩序筑城者",
    titleEn: "The Civic Architect",
    taglineZh: "总想把现实里最琐碎复杂的难题，理成清晰可运行的秩序。",
    taglineEn: "You turn messy, real-world friction into systems that quietly hold together.",
    buildEvidenceZh: (projs, months) =>
      `你在 ${projs.join("、")} 等 ${projs.length} 个核心方向上反复推演真实场景与落地细节${months.length ? `（横跨 ${months[0]} 至 ${months[months.length - 1]}）` : ""}，从不满足于纸上谈兵。`,
    buildEvidenceEn: (projs, months) =>
      `Across ${projs.join(", ")}${months.length ? ` (${months[0]} to ${months[months.length - 1]})` : ""}, you kept returning to real operational grit instead of abstract demos.`,
  },
  {
    id: "aesthetic-craft",
    icon: "feather",
    re: /UI|界面|设计|排版|字体|美学|手写|信纸|视觉|动效|质感|模板|审美|brand|design|glance|tokenglow|letter/i,
    titleZh: "器物美学家",
    titleEn: "The Craft Perfectionist",
    taglineZh: "哪怕只给自己看的界面，也拒绝将就与廉价感。",
    taglineEn: "Even on tools meant only for yourself, you refuse to settle for rough edges.",
    buildEvidenceZh: (projs) =>
      `从 ${projs.join("、")} 的打磨记录来看，你对字距、层次、情绪与“有没有呼吸感”有着近乎固执的直觉要求。`,
    buildEvidenceEn: (projs) =>
      `In ${projs.join(", ")}, your notes reveal an unmistakable insistence on rhythm, visual restraint, and how a screen actually feels to live with.`,
  },
  {
    id: "story-sound-poet",
    icon: "sparkles",
    re: /音乐|歌曲|分轨|谱|音频|suno|stem|music|视频|短片|剧本|分镜|赋|诗|历史|叙事|创作|电影|过年/i,
    titleZh: "声影采集者",
    titleEn: "The Story & Sound Collector",
    taglineZh: "在代码与工程的间隙，始终替情绪、音乐与故事留着一盏灯。",
    taglineEn: "Between engineering sprints, you always keep a lamp lit for sound, cinema, and memory.",
    buildEvidenceZh: (projs) =>
      `你依然为 ${projs.join("、")} 这些带着温度的创作保留精力，把技术当作记录生活与地方记忆的乐器。`,
    buildEvidenceEn: (projs) =>
      `Through ${projs.join(", ")}, you treated software not merely as utility, but as an instrument for music, memory, and storytelling.`,
  },
  {
    id: "midnight-tinkerer",
    icon: "lamp",
    re: /NAS|手机|手表|硬件|本地|私有|部署|自动化|脚本|开源|实验|终端|Cli|docker|sync|backup|arowana|shoucang/i,
    titleZh: "深夜探路人",
    titleEn: "The Midnight Tinkerer",
    taglineZh: "好奇心从不止步于白天的工作清单，总在折腾中摸索新边界。",
    taglineEn: "Curiosity rarely clocks out for you; you learn fastest by taking things apart late at night.",
    buildEvidenceZh: (projs) =>
      `围绕 ${projs.join("、")} 的反复试探与排查，透出你既想“把控每个细节”、又享受把未知折腾通透的那股劲儿。`,
    buildEvidenceEn: (projs) =>
      `Your trail across ${projs.join(", ")} shows someone who stays curious past midnight—stubborn about control, thrilled when a stubborn puzzle clicks.`,
  },
  {
    id: "self-observer",
    icon: "heart",
    re: /疲惫|焦虑|放手|信任|平衡|休息|执念|反思|盲点|完美|节奏|切换|生活|自我|小碗/i,
    titleZh: "清醒的赶路人",
    titleEn: "The Candid Self-Observer",
    taglineZh: "一边全速狂奔，一边始终在问自己：这件事真正值得吗？",
    taglineEn: "You sprint hard, yet still pause to ask whether the race itself still rings true.",
    buildEvidenceZh: (projs) =>
      `在 ${projs.join("、")} 留下的痕迹里，你敢于回头审视自己的急躁与拉扯，这份诚实比任何效率都稀缺。`,
    buildEvidenceEn: (projs) =>
      `Even amid heavy shipping in ${projs.join(", ")}, you kept pausing to examine your own habits, doubts, and tradeoffs—rare honesty in a fast year.`,
  },
];

// 根据真实项目记忆卡与月度记忆卡动态生成 3～4 张年度特质原型卡片
function buildArchetypes(
  projectCards: ProjectMemoryCard[],
  monthCards: MonthMemoryCard[]
): PortraitArchetype[] {
  const scored = ARCHETYPE_SPECS.map((spec) => {
    const matchedProjects: string[] = [];
    const matchedMonths = new Set<string>();
    let score = 0;

    for (const card of projectCards) {
      const hay = `${card.project} ${card.whatBuilt} ${card.hardProblems} ${card.personalityAndObsession} ${(card.notableMoments || []).join(" ")}`;
      if (spec.re.test(hay)) {
        score += 2;
        if (isCleanKeyword(card.project) && matchedProjects.length < 4) {
          matchedProjects.push(card.project);
        }
        const mMatches = (card.dateRange || "").match(/2026-\d{2}/g) || [];
        for (const mm of mMatches) matchedMonths.add(mm);
      }
    }

    for (const m of monthCards) {
      const hay = `${(m.focusThemes || []).join(" ")} ${(m.diverseQuestions || []).join(" ")} ${m.workLifeShift} ${m.moodAndRhythm} ${m.blindSpotsOrTensions}`;
      if (spec.re.test(hay)) {
        score += 1;
        matchedMonths.add(m.month);
      }
    }

    return {
      spec,
      score,
      projects: matchedProjects,
      months: Array.from(matchedMonths).sort(),
    };
  })
    .filter((x) => x.score > 0 && x.projects.length > 0)
    .sort((a, b) => b.score - a.score);

  const picked = scored.slice(0, 4);
  if (picked.length < 3 && projectCards.length > 0) {
    // 兜底补齐真实项目佐证，确保至少呈现 3 张（前提是确有真实项目）
    const existingIds = new Set(picked.map((x) => x.spec.id));
    const fallbackProjs = projectCards
      .map((p) => p.project)
      .filter((name) => isCleanKeyword(name))
      .slice(0, 3);
    for (const spec of ARCHETYPE_SPECS) {
      if (picked.length >= 3) break;
      if (existingIds.has(spec.id)) continue;
      picked.push({
        spec,
        score: 1,
        projects: fallbackProjs,
        months: monthCards.map((m) => m.month),
      });
    }
  }

  return picked.map(({ spec, projects, months }) => ({
    id: spec.id,
    icon: spec.icon,
    titleZh: spec.titleZh,
    titleEn: spec.titleEn,
    taglineZh: spec.taglineZh,
    taglineEn: spec.taglineEn,
    evidenceZh: spec.buildEvidenceZh(projects.slice(0, 3), months),
    evidenceEn: spec.buildEvidenceEn(projects.slice(0, 3), months),
  }));
}

// 构建完整的 2026 年度灵魂画像与好奇心标本馆
export function buildSoulPortrait(
  corpus?: FullCorpus | null,
  dossier?: MemoryDossier | null
): SoulPortrait {
  const projectCards = dossier?.projectCards || [];
  const monthCards = [...(dossier?.monthCards || [])].sort((a, b) =>
    a.month.localeCompare(b.month)
  );

  // 按月合并语料记录数（dossier 缺失时回退 corpus.byMonth）
  const rhythmTimeline: RhythmEntry[] =
    monthCards.length > 0
      ? monthCards.map((m) => ({
          month: m.month,
          itemCount: Number(m.itemCount || corpus?.byMonth?.[m.month]?.length || 0),
          focusThemes: (m.focusThemes || []).slice(0, 6),
          moodAndRhythm: m.moodAndRhythm || "",
          workLifeShift: m.workLifeShift || "",
          blindSpotsOrTensions: m.blindSpotsOrTensions || "",
          narrativeSummary: m.narrativeSummary || "",
        }))
      : Object.entries(corpus?.byMonth || {})
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([month, items]) => ({
            month,
            itemCount: Array.isArray(items) ? items.length : 0,
            focusThemes: Array.from(new Set((items || []).map((i) => i.project).filter(Boolean))).slice(0, 5),
            moodAndRhythm: "",
            workLifeShift: "",
            blindSpotsOrTensions: "",
            narrativeSummary: "",
          }));

  return {
    generatedAt: new Date().toISOString(),
    year: corpus?.year || dossier?.year || 2026,
    dateRange: corpus?.dateRange || dossier?.dateRange || { min: "", max: "" },
    activeMonthsCount: rhythmTimeline.length,
    totalProjects: dossier?.coverage?.totalProjects || corpus?.totalProjects || 0,
    totalItems: corpus?.totalItems || dossier?.coverage?.totalItems || 0,
    keywords: buildKeywords(corpus, dossier),
    archetypes: buildArchetypes(projectCards, monthCards),
    curiosityCabinet: buildCuriosityCabinet(monthCards),
    rhythmTimeline,
  };
}
