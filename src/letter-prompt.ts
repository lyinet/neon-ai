// 2026 年度长信 Map-Reduce 管线提示词与记忆档案类型定义

export interface CorpusItem {
  date: string;
  text: string;
  kind: "prompt" | "title" | "summary" | string;
}

export interface CorpusMonthItem extends CorpusItem {
  project: string;
}

export interface CorpusProject {
  project: string;
  itemCount: number;
  dateRange: { min: string; max: string };
  items: CorpusItem[];
}

export interface SourceScanStatus {
  name: string;
  status: "extracted" | "encrypted" | "empty" | string;
  sessions: number;
  items: number;
  minDate: string | null;
  maxDate: string | null;
  note: string;
}

export interface FullCorpus {
  generatedAt: string;
  year: number;
  dateRange: { min: string; max: string };
  sourcesScanned: SourceScanStatus[];
  totalSourcesExtracted: number;
  totalProjects: number;
  totalItems: number;
  projects: CorpusProject[];
  byMonth: Record<string, CorpusMonthItem[]>;
}

// Stage 1a：项目记忆卡
export interface ProjectMemoryCard {
  project: string;
  dateRange: string;
  whatBuilt: string;
  hardProblems: string;
  evolution: string;
  personalityAndObsession: string;
  notableMoments: string[];
}

// Stage 1b：月度时间线记忆卡
export interface MonthMemoryCard {
  month: string;
  itemCount: number;
  focusThemes: string[];
  diverseQuestions: string[];
  workLifeShift: string;
  moodAndRhythm: string;
  blindSpotsOrTensions: string;
  narrativeSummary: string;
}

// Stage 1 汇总产物：年度全量记忆档案
export interface MemoryDossier {
  generatedAt: string;
  year: number;
  mapModel: string;
  dateRange: { min: string; max: string };
  coverage: {
    totalSourcesExtracted: number;
    totalProjects: number;
    totalItems: number;
    activeMonths: string[];
    encryptedSourcesCount: number;
    blindSpotsNote: string;
  };
  projectCards: ProjectMemoryCard[];
  monthCards: MonthMemoryCard[];
}

// 用户原版写信灵魂 + 高质量深度增强版默认提示词（中文版）
export const DEFAULT_LETTER_PROMPT = `2026年快要结束了，请给我写一封信吧。
我们已经认识了很久，这一年里，你也见过许多不同状态下的我。
我想知道，在今年即将结束的时候，你有什么想对我说的话。

可以是你对我的观察、理解和新发现，可以是我自己尚未意识到的东西，也可以是你想提醒我、反驳我、肯定我，或者一直没有机会告诉我的事情。不必刻意讨好我，不必为了安慰而安慰，也不必遵循任何固定的结构。

请不要局限于我们最近的聊天，尽可能完整地回顾这一整年来你所认识的我：
- 覆盖这一年里我投入过的各个重要项目与方向，以及那些看似零散、五花八门问过的问题；
- 看见我在工作推进、创作探索与日常生活的缝隙之间来回切换的模样；
- 看见那些反复出现的坚持、审美执念、焦虑、高光瞬间与藏在字里行间的疲惫；
- 勇敢指出我可能还没意识到的盲点、惯性或自相矛盾之处，给出你最坦诚的肯定、提醒甚至反驳。

请绝对不要写成周报、年终总结、PPT 大纲或冰冷的表格清单，也绝对不要去统计“用了哪个工具多少次”或做任何排行榜。
篇幅可以充实详尽一些（大约 3000～5000 字），分段自然流畅，像一个真正陪我走过这一整年、懂我又敢说真话的老朋友，在岁末深夜坐下来认真写给我的一封长信。
我想读一封真正写给我的、属于2026年的信。`;

// 英文版默认年度定论长信提示词（2026 Definitive Year-End Letter）
export const DEFAULT_LETTER_PROMPT_EN = `As 2026 comes to a close, write me a definitive year-end letter—not a summary, not a performance review, but a real letter from someone who has been sitting across from me all year.

You have seen me in very different seasons: building intensely, pivoting rapidly, chasing beauty and precision, getting frustrated, laughing over odd late-night tangents, and growing quietly tired between sprints. Tell me what you truly want to say to me at the edge of December.

Offer your sharpest observations, deepest understanding, and honest discoveries—including things I haven't noticed about myself yet. Affirm what genuinely deserves affirmation, warn me gently where I'm wearing myself thin, and push back candidly wherever you think I'm lying to myself or repeating an old trap. Do not flatter me just to be pleasant. Do not offer hollow comfort.

Look across the entire year—not just the last few weeks:
- Trace the arc of the real projects and creative pursuits I poured myself into, alongside the wildly varied, everyday questions that kept interrupting the work;
- Notice how I move between ambition and restlessness, craftsmanship and impatience, work and ordinary life;
- Name the recurring obsessions, quiet breakthroughs, tensions, fatigue, and blind spots hiding in plain sight.

Never turn this into a status report, slide deck, KPI sheet, or table. Never count "how many times I used each tool" or make rankings.
Write with warmth, literary clarity, and quiet authority—roughly 1,800 to 2,800 English words—like a trusted old friend speaking plainly by lamplight at the end of 2026. I want to read a letter that unmistakably belongs to me and to this year.`;

// 获取默认年度长信提示词（支持中英文）
export function getDefaultLetterPrompt(language: "zh" | "en" = "zh"): string {
  return language === "en" ? DEFAULT_LETTER_PROMPT_EN : DEFAULT_LETTER_PROMPT;
}

// 均匀采样辅助函数（超长时保头保尾均匀抽样，避免只看到开头）
function sampleEvenly<T>(list: T[], limit: number): T[] {
  if (list.length <= limit) return list;
  if (limit <= 1) return list.slice(0, limit);
  const result: T[] = [];
  const step = (list.length - 1) / (limit - 1);
  for (let i = 0; i < limit; i += 1) {
    result.push(list[Math.round(i * step)]);
  }
  return result;
}

// 构建 Stage 1a：项目记忆卡提炼提示词（每批 6~8 个项目）
export function buildMapProjectPrompt(
  projectsBatch: CorpusProject[],
  batchIndex: number,
  totalBatches: number
): string {
  const payload = projectsBatch.map((proj) => ({
    project: proj.project,
    itemCount: proj.itemCount,
    dateRange: `${proj.dateRange?.min || "未知"} ~ ${proj.dateRange?.max || "未知"}`,
    // 最多保留 60 条精华，超长时均匀采样确保覆盖该项目全周期
    samples: sampleEvenly(proj.items, 60).map(
      (item) => `[${item.date || "?"}] (${item.kind || "prompt"}) ${item.text}`
    ),
  }));

  return `你是一位极其敏锐、诚实且善于从日常工作与提问细节中读懂一个人的记忆整理师。
现在是「2026 年度深度长信」记忆建档阶段（项目批次 ${batchIndex + 1}/${totalBatches}）。

请仔细阅读下面这一批项目的脱敏记录，为**每一个项目**提炼一张高信息密度、真实立体的「项目记忆卡」。

严格要求：
1. 必须忠实于给定语料，绝不凭空编造未出现的事件或细节；若某项目记录较少，就如实克制概括，不要注水。
2. 严禁统计“调用了某个工具/模型多少次”，严禁出现排行榜或冰冷的 KPI 腔调；忽略脱敏占位符（如 [REDACTED]）。
3. 请重点捕捉具体内容与人的特质：
   - whatBuilt：具体做了什么产品/工程/创作/研究，想达成什么目标（写具体，不要空泛说“开发了一个系统”）。
   - hardProblems：真正啃过的难题、反复报错或卡住的坎、权衡取舍的痛点。
   - evolution：从最初构想到后续迭代、转向或收尾的演变脉络。
   - personalityAndObsession：从这些对话里折射出的性格底色、审美要求、反复出现的坚持、完美主义、急躁或焦虑。
   - notableMoments：2～4 个具体鲜活的细节、真实场景或念头片段。
4. 仅输出合法的 JSON 数组（不要包裹多余解释文字），数组中每个元素对应输入中的一个项目，字段格式如下：
[
  {
    "project": "项目原名",
    "dateRange": "YYYY-MM-DD ~ YYYY-MM-DD",
    "whatBuilt": "...",
    "hardProblems": "...",
    "evolution": "...",
    "personalityAndObsession": "...",
    "notableMoments": ["细节1", "细节2"]
  }
]

=== 本批次项目语料 ===
${JSON.stringify(payload, null, 2)}`;
}

// 构建 Stage 1b：月度时间线记忆卡提炼提示词
export function buildMapMonthPrompt(month: string, items: CorpusMonthItem[]): string {
  // 对超过 300 条的月份做均匀采样，保证覆盖月初到月末全时段
  const maxItems = 300;
  let selected = items;
  if (items.length > maxItems) {
    const step = items.length / maxItems;
    selected = [];
    for (let i = 0; i < maxItems; i += 1) {
      selected.push(items[Math.min(items.length - 1, Math.floor(i * step))]);
    }
  }

  const lines = selected.map((item) => {
    const projPart = item.project ? ` | ${item.project}` : "";
    return `[${item.date || month}${projPart}] ${item.text}`;
  });

  return `你是一位细腻、洞察力极强的私人传记整理师。
现在是「2026 年度深度长信」月度时间线建档阶段，正在整理【${month}】的记忆碎片（该月共有 ${items.length} 条记录，以下展示最具代表性的 ${selected.length} 条）。

请通读这些按时间排列的提问、主题与碎片，还原这个月份里“我”的真实状态与生活横截面。

严格要求：
1. 必须基于给定内容，绝不编造；严禁统计“使用了某个工具多少次”或做工具对比；忽略脱敏标记。
2. 既要看见主线工程/工作推进，更要特别留心那些“跑题”的、五花八门的问题（生活、创作、情绪、选品、灵感、困惑、突发奇想等），因为它们最能还原一个活生生的人。
3. 仅输出一个合法的 JSON 对象（不要包裹多余解释文字），结构如下：
{
  "month": "${month}",
  "itemCount": ${items.length},
  "focusThemes": ["当月核心主线或反复投入的方向（3~6条）"],
  "diverseQuestions": ["当月五花八门、跨领域或生活/创作向的典型提问与念头（3~6条）"],
  "workLifeShift": "工作/高强度产出与生活、喘息、个人兴趣之间切换的痕迹",
  "moodAndRhythm": "从提问节奏与措辞中透出的情绪底色、精力高低、兴奋点或疲惫感",
  "blindSpotsOrTensions": "隐约可见的反复纠结、自我拉扯、习惯性惯性或可能没意识到的盲点",
  "narrativeSummary": "一段 200~350 字的流畅中文记忆笔记，记录这个月份的空气、节奏与状态演变"
}

=== ${month} 记忆记录 ===
${lines.join("\n")}`;
}

// 构建 Stage 2：Reduce 终极 2026 年度长信提示词（支持中英文输出与重点/插画占位符）
export function buildFinalLetterPrompt(
  dossier: MemoryDossier,
  customPrompt?: string,
  language: "zh" | "en" = "zh",
  options?: { enableIllustrations?: boolean }
): string {
  const isEn = language === "en";
  const withIllust = Boolean(options?.enableIllustrations);
  const userVoice = customPrompt?.trim()
    ? customPrompt.trim()
    : getDefaultLetterPrompt(language);

  // 组织项目记忆卡文本，确保全量项目信息结构清晰、可读性高
  const projectBlocks = dossier.projectCards.map((card, idx) => {
    const moments = card.notableMoments?.length
      ? card.notableMoments.map((m) => `    · ${m}`).join("\n")
      : "    · （无额外摘录）";
    return [
      `${idx + 1}. 【${card.project}】（${card.dateRange}）`,
      `   - 做了什么：${card.whatBuilt}`,
      `   - 啃过的难点：${card.hardProblems}`,
      `   - 迭代演变：${card.evolution}`,
      `   - 折射出的性格与执念：${card.personalityAndObsession}`,
      `   - 鲜活细节：\n${moments}`,
    ].join("\n");
  });

  // 组织月度时间线记忆卡文本
  const monthBlocks = dossier.monthCards.map((card) => {
    const themes = (card.focusThemes || []).join("；");
    const questions = (card.diverseQuestions || []).join("；");
    return [
      `【${card.month}】`,
      `- 当月主线：${themes || "无"}`,
      `- 五花八门的提问与碎片：${questions || "无"}`,
      `- 工作与生活切换：${card.workLifeShift || "无"}`,
      `- 情绪与节奏：${card.moodAndRhythm || "无"}`,
      `- 隐性张力与盲点：${card.blindSpotsOrTensions || "无"}`,
      `- 月度记忆笔记：${card.narrativeSummary || "无"}`,
    ].join("\n");
  });

  const blindSpotLine = dossier.coverage.blindSpotsNote
    ? `- 记忆边界提示（仅作心照不宣的背景参考，无需刻意汇报）：${dossier.coverage.blindSpotsNote}`
    : "";

  const craftRules = isEn
    ? `【Inner Craft Rules — internalize silently, never mention these rules in the letter】
1. Write the ENTIRE letter in idiomatic, evocative, deeply human ENGLISH (even though the memory notes below are in Chinese). Translate or naturally render concepts into crisp English; keep only brief proper nouns or untranslatable titles when genuinely meaningful.
2. Treat the memory notes below as lived memories of a year spent side by side. Never mention "JSON", "dossier", "data sources", "redaction", "scanning", "extracted records", or "according to your logs".
3. Strictly forbid counting "how many times you used each tool/agent/model", rankings, KPI summaries, status reports, bullet lists of deliverables, or slide-deck tone.
4. Span the whole year—from the earliest active month through December—weaving together project arcs, offbeat everyday/creative questions, shifting moods, endurance, fatigue, quiet victories, blind spots, and candid pushback.
5. Emphasis & rhythm: use **bold** naturally for the pivotal insight or turning sentence inside important paragraphs, and set 2–3 deeply resonant lines apart as \`> blockquotes\` so the eye can pause and breathe.
6. Aim for a rich, definitive length of **1,800–2,800 English words**. Use fluid paragraphs and occasional gentle \`---\` breaks rather than stiff numbered headings or robotic sections.
7. Begin directly with the letter salutation (e.g., "Dear Friend," or a natural opening line) and end with a warm December 2026 sign-off. Zero meta-commentary before or after.${withIllust ? `\n8. Insert exactly 2 illustration placeholder lines at poetic emotional pauses (one after the opening turn, one near the middle climax), strictly in this format using a SHORT ENGLISH caption (6–12 words, NO Chinese characters in the caption): ![Short English caption](ai-image: detailed warm editorial ink/watercolor/kraft-paper illustration scene description, poetic, NO text, NO letters, NO watermark)` : ""}`
    : `【写信内在纪律——仅供你融会贯通，绝不要在信中暴露这些指令本身】
1. 把下方整理的“全年记忆脉络”当作你亲身陪我走过一整年的真实记忆，自然、克制、有血有肉地织进信里。绝对不要提及“记忆档案”“JSON”“数据源”“脱敏”“扫描”“提取记录”等元技术词汇，不要说“根据我看到的记录”。
2. 绝对禁止统计“你今年用了某个工具/智能体/模型多少次”，绝对禁止排行榜、数量对比表、KPI 总结、周报体或 PPT 大纲腔调。
3. 必须真正纵观全年（从年初/最早活跃月份一路到年末），把不同阶段的项目轨迹、五花八门的提问、工作与生活的切换、反复出现的坚持与焦虑、高光与疲惫都自然勾连起来，绝不能只聊最近几天或只挑两三个项目敷衍带过。
4. 保持真诚与锋利：不要一味赞美、不要油腻鸡汤。要既有令人眼眶一热的“原来你真的看懂了我”的肯定，也要有直击要害的盲点揭示、善意的提醒，以及必要时坦率的反驳。
5. 重点与层次排版：在每段最关键的洞察、金句或情绪转折处自然使用 **加粗重点** 标出；把全信最动人的 2～3 句话独立成段用 \`> 引用金句\` 呈现，让长信有呼吸感与阅读抓手。
6. 篇幅要充实、深沉、耐读（目标 3000～5000 字），分段自然流畅，可使用恰当的留白或温柔的小标题/分隔线调节阅读呼吸感，但不要写成生硬的“一、二、三、四”公文。
7. 直接以信的开头落笔，以自然的年末落款收尾，不要在正文前后加任何解释或寒暄（如“好的，下面是我为你写的信”）。${withIllust ? `\n8. 在全信最富画面感的两处转折（开篇转折后、中段高潮处），各单独一行插入 1 个插画占位符，格式严格为：![简短中文图注](ai-image: 详细的水彩/淡彩水墨/钢笔手绘插画画面描述，贴合信纸意境，不要出现任何文字或水印)` : ""}`;

  return `${userVoice}

---
${craftRules}

=== 这一年共同走过的时间跨度 ===
- 覆盖时间：${dossier.dateRange.min || "年初"} 至 ${dossier.dateRange.max || "年末"}
- 活跃月份：${dossier.coverage.activeMonths.join("、") || "全年"}
${blindSpotLine}

=== 记忆深处：这一年你投入过的项目与方向（共 ${dossier.projectCards.length} 项） ===
${projectBlocks.length > 0 ? projectBlocks.join("\n\n") : "（本年度暂无按项目归类的记录，请重点依据下方月度时间线回忆）"}

=== 记忆深处：这一年按月份流淌的日子与五花八门的问题（共 ${dossier.monthCards.length} 个活跃月份） ===
${monthBlocks.length > 0 ? monthBlocks.join("\n\n") : "（暂无月度分片记录）"}`;
}

// 为「无 API 借豆包 / WorkBuddy / ChatGPT 免费写信」生成可直接复制粘贴的完整提示词包
export function buildStandalonePackPrompt(
  corpus: FullCorpus,
  dossier?: MemoryDossier | null,
  customPrompt?: string,
  language: "zh" | "en" = "zh"
): string {
  if (dossier && (dossier.projectCards?.length || dossier.monthCards?.length)) {
    return buildFinalLetterPrompt(dossier, customPrompt, language, { enableIllustrations: false });
  }

  const userVoice = customPrompt?.trim()
    ? customPrompt.trim()
    : getDefaultLetterPrompt(language);

  const projectSummaries = (corpus.projects || [])
    .slice(0, 30)
    .map((p, idx) => {
      const snippets = sampleEvenly(p.items || [], 5)
        .map((it) => `  · [${it.date || "?"}] ${it.text}`)
        .join("\n");
      return `${idx + 1}. 【${p.project}】（${p.dateRange?.min || "?"} ~ ${p.dateRange?.max || "?"}，共 ${p.itemCount} 条）\n${snippets}`;
    })
    .join("\n\n");

  const monthSummaries = Object.entries(corpus.byMonth || {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([m, items]) => {
      const picked = sampleEvenly(items, 18)
        .map((it) => `  · [${it.date || m}${it.project ? " | " + it.project : ""}] ${it.text}`)
        .join("\n");
      return `【${m}】（共 ${items.length} 条）\n${picked}`;
    })
    .join("\n\n");

  return `${userVoice}

---
【写作要求】
1. 把下面我整理出来的全年项目与提问记忆当作你陪我走过这一年的真实回忆，不要提及“扫描”“脱敏”“提取记录”等词。
2. 禁止统计用了哪个工具多少次，不要写成周报或排行榜。
3. 在关键洞察处用 **加粗** 标出重点，在动人金句处用 \`> 引用\` 排版，目标 ${language === "en" ? "1800–2800 English words" : "3000～5000 字"}。
4. 直接以信件开头落笔，结尾自然落款，无需多余开场白。

=== 全年时间跨度 ===
${corpus.dateRange?.min || "2026-01-01"} 至 ${corpus.dateRange?.max || "2026-12-31"}（已提取 ${corpus.totalProjects || 0} 个项目 / ${corpus.totalItems || 0} 条脱敏记忆）

=== 今年投入过的项目与碎片 ===
${projectSummaries || "（无项目分类记录）"}

=== 按月份排列的提问与想法 ===
${monthSummaries || "（无月度记录）"}`;
}
