// 2026 年度长信两阶段 Map-Reduce 管线（全盘筛选扫描 -> Map 建档 -> Reduce 写信 -> 模板渲染与入库）

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "./env.js";
import {
  generateImageWithRole,
  generateWithRole,
  loadSettings,
  streamWithRole,
} from "./ai-providers.js";
import { computeLetterStreamTimeouts } from "./stream-timeouts.js";
import { getSql } from "./db.js";
import { resolvePythonCommand } from "./runtime.js";
import {
  buildFinalLetterPrompt,
  buildMapMonthPrompt,
  buildMapProjectPrompt,
  type CorpusMonthItem,
  type CorpusProject,
  type FullCorpus,
  type MemoryDossier,
  type MonthMemoryCard,
  type ProjectMemoryCard,
} from "./letter-prompt.js";
import { getTemplateById, renderTemplateLetterHtml } from "./templates.js";

export type {
  CorpusItem,
  CorpusMonthItem,
  CorpusProject,
  FullCorpus,
  MemoryDossier,
  MonthMemoryCard,
  ProjectMemoryCard,
  SourceScanStatus,
} from "./letter-prompt.js";

export interface ExtractFilterOptions {
  selectedSources?: string[];
  excludeSources?: string[];
  categories?: string[];
}

export interface RunReviewOptions {
  model?: string; // 覆盖最终写信模型（为空时读取 settings.writer.model）
  mapModel?: string; // 覆盖 Map 分片提炼模型（为空时读取 settings.mapper.model）
  fallbackModel?: string; // Neon 主写信模型超时/429 时的自动回退模型
  customPrompt?: string; // 用户自定义/微调后的写信提示词
  skipExtract?: boolean; // 是否跳过重新执行 python3 scripts/extract_full.py
  reuseDossier?: boolean; // 是否复用现有 data/memory-dossier-2026.json（跳过重复 Map）
  templateId?: string; // 信纸模板 ID（为空时读取 settings.defaultTemplateId）
  language?: "zh" | "en"; // 输出语言（为空时读取 settings.defaultLanguage）
  enableIllustrations?: boolean; // 是否自动调用插画生图 AI 生成 2 张专属插图
  selectedSources?: string[]; // 仅纳入指定数据源（透传 --sources）
  excludeSources?: string[]; // 排除指定数据源（透传 --exclude）
  onProgress?: (stage: string, detail: string) => void;
}

export interface LetterIllustration {
  url: string;
  caption: string;
}

export interface ReviewResult {
  id?: string;
  model: string;
  mapModel: string;
  templateId: string;
  templateName: string;
  language: "zh" | "en";
  illustrations: LetterIllustration[];
  generatedAt: string;
  totalSources: number;
  totalProjects: number;
  totalItems: number;
  dateRange: { min: string; max: string };
  letterMarkdown: string;
  dossierSummary: MemoryDossier;
  mdPath: string;
  htmlPath: string;
  langMdPath: string;
  langHtmlPath: string;
  savedToDb: boolean;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(currentDir, "..");
const EXTRACT_SCRIPT_PATH = path.join(PROJECT_ROOT, "scripts", "extract_full.py");
const CORPUS_PATH = path.join(PROJECT_ROOT, "data", "full-corpus.json");
const DOSSIER_PATH = path.join(PROJECT_ROOT, "data", "memory-dossier-2026.json");
const REPORTS_DIR = path.join(PROJECT_ROOT, "reports");
const LETTER_MD_PATH = path.join(REPORTS_DIR, "letter-2026.md");
const LETTER_HTML_PATH = path.join(REPORTS_DIR, "letter-2026.html");

const UUID_LIKE_RE = /^(agent-)?[0-9a-f]{8}-[0-9a-f-]{12,}$/i;

// 运行全盘只读提取脚本 scripts/extract_full.py（支持按源/排除/分类筛选透传）
export async function runFullExtraction(
  onProgress?: (stage: string, detail: string) => void,
  filter?: ExtractFilterOptions
): Promise<void> {
  if (!fs.existsSync(EXTRACT_SCRIPT_PATH)) {
    throw new Error(`找不到全盘扫描脚本：${EXTRACT_SCRIPT_PATH}`);
  }

  const cliArgs = [EXTRACT_SCRIPT_PATH];
  const filterHints: string[] = [];
  if (filter?.selectedSources?.length) {
    const joined = filter.selectedSources.map((s) => s.trim()).filter(Boolean).join(",");
    if (joined) {
      cliArgs.push("--sources", joined);
      filterHints.push(`仅含：${joined}`);
    }
  }
  if (filter?.excludeSources?.length) {
    const joined = filter.excludeSources.map((s) => s.trim()).filter(Boolean).join(",");
    if (joined) {
      cliArgs.push("--exclude", joined);
      filterHints.push(`排除：${joined}`);
    }
  }
  if (filter?.categories?.length) {
    const joined = filter.categories.map((s) => s.trim()).filter(Boolean).join(",");
    if (joined) {
      cliArgs.push("--categories", joined);
      filterHints.push(`分类：${joined}`);
    }
  }

  onProgress?.(
    "extract",
    filterHints.length
      ? `正在按筛选条件扫描记忆源（${filterHints.join(" | ")}）...`
      : "正在执行全盘只读扫描（scripts/extract_full.py）..."
  );

  const py = resolvePythonCommand();
  if (!py.available) {
    throw new Error("未检测到可用的 Python 3 解释器，请先安装 Python 3（macOS/Linux: python3，Windows: python）");
  }

  await new Promise<void>((resolve, reject) => {
    const child = spawn(py.command, [...py.prefixArgs, ...cliArgs], {
      cwd: PROJECT_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
      windowsHide: true,
    });

    let stdoutBuf = "";
    let stderrBuf = "";
    let finished = false;

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        child.kill("SIGTERM");
        reject(new Error("全盘扫描脚本执行超时（>180s）"));
      }
    }, 180_000);

    child.stdout.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf-8");
      stdoutBuf += text;
      const lastLine = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .pop();
      if (lastLine) onProgress?.("extract", lastLine.slice(0, 160));
    });

    child.stderr.on("data", (chunk: Buffer) => {
      stderrBuf += chunk.toString("utf-8");
    });

    child.on("error", (err) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        reject(new Error(`启动 python3 扫描脚本失败：${err.message}`));
      }
    });

    child.on("close", (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (code === 0) {
        onProgress?.("extract", "记忆源只读扫描完成，已更新 data/full-corpus.json");
        resolve();
      } else {
        const detail = (stderrBuf || stdoutBuf).trim().slice(-600);
        reject(new Error(`扫描脚本异常退出（code=${code}）：${detail || "无输出"}`));
      }
    });
  });
}

// 受控并发执行器
async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function next(): Promise<void> {
    while (cursor < items.length) {
      const current = cursor;
      cursor += 1;
      results[current] = await worker(items[current], current);
    }
  }

  const workerCount = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: workerCount }, () => next()));
  return results;
}

// 稳健解析模型输出的 JSON（兼容代码围栏与前后文本）
function parseJsonFromModelOutput<T>(raw: string): T | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const firstB = candidate.indexOf("[");
    const lastB = candidate.lastIndexOf("]");
    const firstO = candidate.indexOf("{");
    const lastO = candidate.lastIndexOf("}");
    const slices: string[] = [];
    if (firstB !== -1 && lastB > firstB) slices.push(candidate.slice(firstB, lastB + 1));
    if (firstO !== -1 && lastO > firstO) slices.push(candidate.slice(firstO, lastO + 1));
    slices.sort((a, b) => candidate.indexOf(a) - candidate.indexOf(b));
    for (const slice of slices) {
      try {
        return JSON.parse(slice) as T;
      } catch {
        // 继续尝试下一个候选区间
      }
    }
    return null;
  }
}

function buildFallbackProjectCards(batch: CorpusProject[]): ProjectMemoryCard[] {
  return batch.map((proj) => ({
    project: proj.project,
    dateRange: `${proj.dateRange?.min || "未知"} ~ ${proj.dateRange?.max || "未知"}`,
    whatBuilt: `围绕「${proj.project}」持续投入了 ${proj.itemCount} 条相关记录。`,
    hardProblems: "细节待结合上下文进一步回顾。",
    evolution: "在对应时间段内持续推进与迭代。",
    personalityAndObsession: "对具体问题保持追问与落地导向。",
    notableMoments: proj.items.slice(0, 3).map((item) => item.text.slice(0, 120)),
  }));
}

function buildFallbackMonthCard(month: string, items: CorpusMonthItem[]): MonthMemoryCard {
  const projects = Array.from(new Set(items.map((i) => i.project).filter(Boolean))).slice(0, 5);
  return {
    month,
    itemCount: items.length,
    focusThemes: projects.length > 0 ? projects : [`${month} 日常探索与思考`],
    diverseQuestions: items.slice(0, 4).map((i) => i.text.slice(0, 100)),
    workLifeShift: "在项目推进与日常零散提问之间自然切换。",
    moodAndRhythm: "保持持续思考与提问的节奏。",
    blindSpotsOrTensions: "该月细节由保底摘要生成，需结合全年脉络体会。",
    narrativeSummary: `${month} 共留下 ${items.length} 条记忆片段，涉及 ${projects.join("、") || "多个日常话题"} 等方向。`,
  };
}

// 经 mapper 角色执行带一次重试的 Map 提炼调用
async function generateMapText(
  prompt: string,
  modelOverride?: string,
  timeoutMs = 65_000
): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await generateWithRole("mapper", prompt, { modelOverride, timeoutMs });
      if (res.text.trim()) return res.text;
      lastError = new Error("Map 模型返回空文本");
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

function chunkArray<T>(list: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < list.length; i += size) {
    batches.push(list.slice(i, i + size));
  }
  return batches;
}

// Stage 1：Map 全量记忆建档
async function buildMemoryDossier(
  corpus: FullCorpus,
  mapModel: string,
  onProgress?: (stage: string, detail: string) => void
): Promise<MemoryDossier> {
  const cleanProjects = (corpus.projects || [])
    .filter((p) => p && p.project && !UUID_LIKE_RE.test(p.project) && (p.items?.length || 0) > 0)
    .sort((a, b) => (b.itemCount || b.items.length) - (a.itemCount || a.items.length))
    .slice(0, 60);

  const projectBatches = chunkArray(cleanProjects, 7);
  const monthEntries = Object.entries(corpus.byMonth || {})
    .filter(([month, list]) => Boolean(month) && Array.isArray(list) && list.length > 0)
    .sort(([a], [b]) => a.localeCompare(b));

  onProgress?.(
    "map_projects",
    `开始 Map 记忆建档：${cleanProjects.length} 个项目（${projectBatches.length} 批）与 ${monthEntries.length} 个活跃月份，模型 ${mapModel}`
  );

  let completedBatches = 0;
  const projectCardGroups = await runWithConcurrency(projectBatches, 3, async (batch, idx) => {
    const prompt = buildMapProjectPrompt(batch, idx, projectBatches.length);
    try {
      const raw = await generateMapText(prompt, mapModel);
      const parsed = parseJsonFromModelOutput<unknown>(raw);
      completedBatches += 1;
      onProgress?.("map_projects", `项目记忆卡提炼进度：${completedBatches}/${projectBatches.length} 批已完成`);

      let rawCards: Partial<ProjectMemoryCard>[] | null = null;
      if (Array.isArray(parsed)) {
        rawCards = parsed as Partial<ProjectMemoryCard>[];
      } else if (parsed && typeof parsed === "object") {
        const arrayVal = Object.values(parsed as Record<string, unknown>).find((v) => Array.isArray(v));
        if (Array.isArray(arrayVal)) rawCards = arrayVal as Partial<ProjectMemoryCard>[];
      }

      if (rawCards && rawCards.length > 0) {
        const byName = new Map<string, Partial<ProjectMemoryCard>>();
        for (const card of rawCards) {
          if (card?.project) byName.set(String(card.project).trim().toLowerCase(), card);
        }
        return batch.map((proj, cardIdx) => {
          const matched = byName.get(proj.project.trim().toLowerCase()) || rawCards?.[cardIdx] || null;
          if (!matched) return buildFallbackProjectCards([proj])[0];
          return {
            project: matched.project || proj.project,
            dateRange:
              matched.dateRange || `${proj.dateRange?.min || "未知"} ~ ${proj.dateRange?.max || "未知"}`,
            whatBuilt: matched.whatBuilt || `围绕「${proj.project}」持续投入探索与推进。`,
            hardProblems: matched.hardProblems || "",
            evolution: matched.evolution || "",
            personalityAndObsession: matched.personalityAndObsession || "",
            notableMoments: Array.isArray(matched.notableMoments)
              ? matched.notableMoments.map(String).slice(0, 5)
              : [],
          };
        });
      }
      return buildFallbackProjectCards(batch);
    } catch (err) {
      completedBatches += 1;
      onProgress?.(
        "map_projects",
        `第 ${idx + 1} 批项目提炼降级为保底摘要（${err instanceof Error ? err.message : String(err)}）`
      );
      return buildFallbackProjectCards(batch);
    }
  });

  const projectCards = projectCardGroups.flat();

  let completedMonths = 0;
  const monthCards = await runWithConcurrency(monthEntries, 4, async ([month, items]) => {
    const prompt = buildMapMonthPrompt(month, items);
    try {
      const raw = await generateMapText(prompt, mapModel);
      const parsed = parseJsonFromModelOutput<Partial<MonthMemoryCard>>(raw);
      completedMonths += 1;
      onProgress?.("map_months", `月度时间线记忆卡进度：${completedMonths}/${monthEntries.length}（${month}）`);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return {
          month,
          itemCount: items.length,
          focusThemes: Array.isArray(parsed.focusThemes) ? parsed.focusThemes : [],
          diverseQuestions: Array.isArray(parsed.diverseQuestions) ? parsed.diverseQuestions : [],
          workLifeShift: parsed.workLifeShift || "",
          moodAndRhythm: parsed.moodAndRhythm || "",
          blindSpotsOrTensions: parsed.blindSpotsOrTensions || "",
          narrativeSummary: parsed.narrativeSummary || "",
        };
      }
      return buildFallbackMonthCard(month, items);
    } catch (err) {
      completedMonths += 1;
      onProgress?.(
        "map_months",
        `月份 ${month} 提炼降级为保底摘要（${err instanceof Error ? err.message : String(err)}）`
      );
      return buildFallbackMonthCard(month, items);
    }
  });

  const encryptedSources = (corpus.sourcesScanned || []).filter((s) => s.status === "encrypted");
  const blindSpotsNote =
    encryptedSources.length > 0
      ? `另有 ${encryptedSources.length} 个加密或独立端上的对话未能直读，信中不必强行猜测未见过的生活片段。`
      : "";

  const dossier: MemoryDossier = {
    generatedAt: new Date().toISOString(),
    year: corpus.year || 2026,
    mapModel,
    dateRange: corpus.dateRange || { min: "", max: "" },
    coverage: {
      totalSourcesExtracted: corpus.totalSourcesExtracted || 0,
      totalProjects: cleanProjects.length,
      totalItems: corpus.totalItems || 0,
      activeMonths: monthEntries.map(([m]) => m),
      encryptedSourcesCount: encryptedSources.length,
      blindSpotsNote,
    },
    projectCards,
    monthCards,
  };

  fs.mkdirSync(path.dirname(DOSSIER_PATH), { recursive: true });
  fs.writeFileSync(DOSSIER_PATH, JSON.stringify(dossier, null, 2), "utf-8");
  onProgress?.("map_done", `年度记忆档案已保存：${projectCards.length} 张项目卡、${monthCards.length} 张月度卡`);
  return dossier;
}

// 兼容导出：委托给模板引擎渲染独立信纸 HTML
export function renderLetterHtml(result: {
  letterMarkdown: string;
  model: string;
  generatedAt: string;
  totalSources: number;
  totalProjects: number;
  totalItems: number;
  dateRange: { min: string; max: string };
  templateId?: string;
  dossierSummary?: unknown;
}): string {
  return renderTemplateLetterHtml({
    ...result,
    templateId: result.templateId,
  });
}

// 写入 Postgres annual_reports 表
async function saveLetterToPostgres(params: {
  year: number;
  model: string;
  totalSources: number;
  totalProjects: number;
  totalItems: number;
  letterMarkdown: string;
}): Promise<{ saved: boolean; id?: string }> {
  const sql = getSql();
  if (!sql) return { saved: false };

  await sql`
    CREATE TABLE IF NOT EXISTS annual_reports (
      id BIGSERIAL PRIMARY KEY,
      year INTEGER NOT NULL,
      model TEXT NOT NULL,
      total_agents INTEGER NOT NULL,
      total_sessions INTEGER NOT NULL,
      total_messages INTEGER NOT NULL,
      markdown_report TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  const rows = (await sql`
    INSERT INTO annual_reports (year, model, total_agents, total_sessions, total_messages, markdown_report)
    VALUES (
      ${params.year},
      ${params.model},
      ${params.totalSources},
      ${params.totalProjects},
      ${params.totalItems},
      ${params.letterMarkdown}
    )
    RETURNING id
  `) as Array<{ id: string | number }>;

  return { saved: true, id: rows?.[0]?.id !== undefined ? String(rows[0].id) : undefined };
}

// 经 writer 角色流式撰写长信，校验最低字数
async function writeWithWriterRole(
  prompt: string,
  modelOverride: string,
  onProgress?: (stage: string, detail: string) => void,
  firstTokenTimeoutCapSec?: number
): Promise<{ text: string; model: string }> {
  const timeouts = computeLetterStreamTimeouts(prompt.length, firstTokenTimeoutCapSec);
  let first = true;
  let lastReported = 0;
  let reasoningChars = 0;
  let lastReasoningReported = 0;

  onProgress?.(
    "reduce",
    `模型 ${modelOverride} 正在思考中（提示词约 ${prompt.length} 字，首 token 最长等待 ${Math.round(timeouts.firstChunkTimeoutMs / 1000)} 秒）...`
  );

  const res = await streamWithRole("writer", prompt, {
    modelOverride,
    firstChunkTimeoutMs: timeouts.firstChunkTimeoutMs,
    idleTimeoutMs: timeouts.idleTimeoutMs,
    totalTimeoutMs: timeouts.totalTimeoutMs,
    onReasoning: (delta) => {
      reasoningChars += delta.length;
      if (lastReasoningReported === 0 || reasoningChars - lastReasoningReported >= 400) {
        lastReasoningReported = reasoningChars;
        onProgress?.(
          "reduce",
          `模型 ${modelOverride} 思考中（已接收约 ${reasoningChars} 字推理过程），请稍候，思考结束后会开始撰写长信...`
        );
      }
    },
    onText: (_delta, accumulated) => {
      if (first) {
        first = false;
        onProgress?.("reduce", `模型 ${modelOverride} 已开始落笔，正在撰写 2026 年度长信...`);
      }
      if (accumulated.length - lastReported >= 350) {
        lastReported = accumulated.length;
        onProgress?.("reduce", `正在撰写中（${modelOverride}），已落笔约 ${accumulated.length} 字...`);
      }
    },
  });

  const cleaned = res.text.trim();
  if (cleaned.length < 200) {
    throw new Error(`模型 ${modelOverride} 返回内容过短（仅 ${cleaned.length} 字），触发质量保护`);
  }
  return { text: cleaned, model: res.model };
}

// 根据模板推断插画美术风格描述
function getIllustrationStyleHint(templateId?: string): string {
  const tpl = getTemplateById(templateId);
  if (tpl.ornamentStyle === "guofeng" || tpl.ornamentStyle === "gaozhi") {
    return "Delicate Chinese ink-wash and soft mineral watercolor editorial illustration on warm rice paper background, poetic minimal negative space, no text, no letters, no watermark";
  }
  if (tpl.ornamentStyle === "parchment" || tpl.ornamentStyle === "kraft") {
    return "Vintage European sepia fountain-pen sketch and warm watercolor bookplate illustration on aged cream paper, timeless literary aesthetic, no text, no letters, no watermark";
  }
  if (tpl.ornamentStyle === "linen") {
    return "Refined minimalist indigo ink line drawing with subtle watercolor wash on clean cotton linen paper, airy modern editorial style, no text, no letters, no watermark";
  }
  return "Warm hand-drawn watercolor and fine ink editorial illustration on soft ivory paper, calm nostalgic mood, no text, no letters, no watermark";
}

// 检测正文是否以中文为主（CJK 字符 >= 30 视为中文）
function isChineseText(text: string): boolean {
  const matches = text.match(/[\u4e00-\u9fff]/g);
  return (matches ? matches.length : 0) >= 30;
}

// 为长信生成并嵌入专属插图（优先解析正文中 ai-image: 占位符，否则按语种由 AI 提炼 2 处意境并插入）
export async function illustrateLetterMarkdown(
  markdown: string,
  opts?: {
    templateId?: string;
    maxImages?: number;
    language?: "zh" | "en";
    onProgress?: (stage: string, detail: string) => void;
  }
): Promise<{ markdown: string; images: LetterIllustration[] }> {
  const maxImages = Math.max(1, Math.min(3, opts?.maxImages ?? 2));
  const lang: "zh" | "en" = opts?.language ?? (isChineseText(markdown) ? "zh" : "en");
  const isEn = lang === "en";
  const styleHint = getIllustrationStyleHint(opts?.templateId);
  const images: LetterIllustration[] = [];
  const placeholderRe = /!\[([^\]]*)\]\(ai-image:\s*([^)]+)\)/gi;

  const matches = Array.from(markdown.matchAll(placeholderRe));
  if (matches.length > 0) {
    let nextMd = markdown;
    let count = 0;
    for (const m of matches) {
      const fullTag = m[0];
      const rawCaption = (m[1] || "").trim();
      const caption =
        rawCaption && !(isEn && /[\u4e00-\u9fff]/.test(rawCaption))
          ? rawCaption
          : isEn
            ? `Year-end editorial illustration ${count + 1}`
            : "岁末手绘插画";
      const imgPrompt = (m[2] || "").trim();
      if (count >= maxImages || !imgPrompt) {
        nextMd = nextMd.replace(fullTag, "");
        continue;
      }
      count += 1;
      opts?.onProgress?.("illustrate", `正在绘制第 ${count}/${Math.min(matches.length, maxImages)} 张专属插画：${caption}...`);
      try {
        const res = await generateImageWithRole(imgPrompt, {
          filenamePrefix: `letter-${count}`,
          styleHint,
        });
        nextMd = nextMd.replace(fullTag, `![${caption}](${res.url})`);
        images.push({ url: res.url, caption });
      } catch (err) {
        opts?.onProgress?.(
          "illustrate",
          `第 ${count} 张插画生成失败已跳过（${err instanceof Error ? err.message : String(err)}）`
        );
        nextMd = nextMd.replace(fullTag, "");
      }
    }
    return { markdown: nextMd.replace(/\n{3,}/g, "\n\n").trim(), images };
  }

  // 若正文不含占位符（例如给既有长信点击「一键配图」），则按段落规划插画
  const cleanMd = markdown.replace(/!\[[^\]]*\]\(\/reports\/images\/[^)]+\)\s*/g, "").trim();
  const paragraphs = cleanMd.split(/\n{2,}/).filter((p) => p.trim().length > 0);
  if (paragraphs.length < 4) {
    throw new Error("当前长信篇幅过短，暂不适合自动插图");
  }

  const numberedPreview = paragraphs
    .slice(0, 32)
    .map((p, idx) => `[P${idx}] ${p.replace(/\s+/g, " ").slice(0, 120)}`)
    .join("\n");

  const planPrompt = isEn
    ? `You are a book designer and editorial illustration art director. Read the preview paragraphs of this 2026 English year-end letter and select ${maxImages} emotionally resonant pauses to place warm illustrations (avoid P0 and the final 2 paragraphs; space them naturally across the first half and middle/late half). Output ONLY a valid JSON array with no extra commentary.

Format:
[
  {
    "afterParagraph": 3,
    "caption": "Poetic short English caption (6-12 words, NO Chinese characters)",
    "prompt": "Detailed visual scene description in English, poetic, warm, evocative, NO text, NO words, NO watermark"
  }
]

=== Paragraph Preview ===
${numberedPreview}`
    : `你是一位书信装帧与插画艺术总监。请通读下面的年度长信段落预览，挑出 ${maxImages} 个最适合插入温暖插画的位置（避开第 0 段和最后 2 段，尽量分散在前中段和后中段），并输出严格合法的 JSON 数组（不要任何多余文字）。

格式要求：
[
  {
    "afterParagraph": 3,
    "caption": "简短中文图注（6~14字，如：深夜灯下的旧书桌与终端微光）",
    "prompt": "Detailed visual scene description in English, poetic, warm, evocative, NO text, NO words, NO watermark"
  }
]

=== 段落预览 ===
${numberedPreview}`;

  opts?.onProgress?.("illustrate", "正在通读长信，构思专属插画意境...");
  const planRes = await generateWithRole("mapper", planPrompt, { timeoutMs: 45_000 });
  const planned = parseJsonFromModelOutput<
    Array<{ afterParagraph?: number; caption?: string; prompt?: string }>
  >(planRes.text);

  if (!Array.isArray(planned) || planned.length === 0) {
    throw new Error("未能从长信中提炼出插画构想，请重试");
  }

  const insertions: Array<{ index: number; line: string }> = [];
  let idxNum = 0;
  for (const item of planned.slice(0, maxImages)) {
    const promptTxt = (item.prompt || "").trim();
    const rawCap = (item.caption || "").trim();
    const caption = (
      rawCap && !(isEn && /[\u4e00-\u9fff]/.test(rawCap))
        ? rawCap
        : isEn
          ? `Year-end reflection illustration ${idxNum + 1}`
          : "岁末插画"
    ).slice(0, 72);
    const afterIdx = Math.max(
      1,
      Math.min(paragraphs.length - 2, Number(item.afterParagraph ?? (idxNum + 1) * Math.floor(paragraphs.length / 3)))
    );
    if (!promptTxt) continue;
    idxNum += 1;
    opts?.onProgress?.("illustrate", `正在绘制第 ${idxNum}/${Math.min(planned.length, maxImages)} 张插画：${caption}...`);
    const imgRes = await generateImageWithRole(promptTxt, {
      filenamePrefix: `letter-${idxNum}`,
      styleHint,
    });
    images.push({ url: imgRes.url, caption });
    insertions.push({ index: afterIdx, line: `![${caption}](${imgRes.url})` });
  }

  if (insertions.length === 0) {
    throw new Error("插画生成未返回有效图片");
  }

  // 从后向前插入避免下标偏移
  insertions.sort((a, b) => b.index - a.index);
  const nextParas = [...paragraphs];
  for (const ins of insertions) {
    nextParas.splice(ins.index + 1, 0, ins.line);
  }

  return { markdown: nextParas.join("\n\n"), images };
}

// 执行完整的 2026 年度长信 Map-Reduce 管线
export async function runLetterPipeline(options: RunReviewOptions = {}): Promise<ReviewResult> {
  const settings = loadSettings();
  const onProgress = options.onProgress;

  const primaryModel = options.model?.trim() || settings.writer.model;
  const mapModel = options.mapModel?.trim() || settings.mapper.model;
  const fallbackModel =
    options.fallbackModel?.trim() || settings.fallbackModel || process.env.NEON_AI_FALLBACK_MODEL || "gemini-3-5-flash";
  const language: "zh" | "en" = options.language || settings.defaultLanguage || "zh";
  const enableIllustrations =
    typeof options.enableIllustrations === "boolean"
      ? options.enableIllustrations
      : settings.enableIllustrations;
  const template = getTemplateById(options.templateId || settings.defaultTemplateId);
  const skipExtract = Boolean(options.skipExtract);
  const reuseDossier = Boolean(options.reuseDossier);

  // Step 0：按筛选条件运行全盘只读提取
  if (!skipExtract) {
    await runFullExtraction(onProgress, {
      selectedSources: options.selectedSources,
      excludeSources: options.excludeSources,
    });
  } else {
    onProgress?.("extract", "已跳过重新扫描，直接复用现有 data/full-corpus.json");
  }

  if (!fs.existsSync(CORPUS_PATH)) {
    throw new Error(
      `找不到全量语料文件 ${CORPUS_PATH}，请去掉 --skip-extract 或先运行 python3 scripts/extract_full.py`
    );
  }

  const corpus = JSON.parse(fs.readFileSync(CORPUS_PATH, "utf-8")) as FullCorpus;
  const dateRange = corpus.dateRange || { min: "", max: "" };

  // Step 1：Map 建档（若开启 reuseDossier 且现有档案完整，直接复用跳过重复 Map）
  let dossier: MemoryDossier | null = null;
  if (reuseDossier && fs.existsSync(DOSSIER_PATH)) {
    try {
      const cached = JSON.parse(fs.readFileSync(DOSSIER_PATH, "utf-8")) as MemoryDossier;
      if (cached && (cached.projectCards?.length || cached.monthCards?.length)) {
        dossier = cached;
        onProgress?.(
          "map_done",
          `已复用现有年度记忆档案（${cached.projectCards?.length || 0} 张项目卡、${cached.monthCards?.length || 0} 张月度卡），跳过重复 Map`
        );
      }
    } catch {
      dossier = null;
    }
  }
  if (!dossier) {
    dossier = await buildMemoryDossier(corpus, mapModel, onProgress);
  }

  // Step 2：Reduce 撰信（走 settings.writer；Neon 遇超时/429 自动回退至 fallbackModel）
  const finalPrompt = buildFinalLetterPrompt(dossier, options.customPrompt, language, {
    enableIllustrations,
  });
  onProgress?.(
    "reduce",
    `正在调用主写信模型 ${primaryModel}（${settings.writer.provider} / 语言：${language === "en" ? "English" : "中文"} / 模板：${template.name}）...`
  );

  let actualModel = primaryModel;
  let letterMarkdown = "";

  try {
    const written = await writeWithWriterRole(
      finalPrompt,
      primaryModel,
      onProgress,
      settings.firstTokenTimeoutSec
    );
    letterMarkdown = written.text;
    actualModel = written.model;
  } catch (primaryErr) {
    const reason = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
    const canFallback = settings.writer.provider === "neon" && fallbackModel && fallbackModel !== primaryModel;
    if (canFallback) {
      onProgress?.(
        "reduce_fallback",
        `主模型 ${primaryModel} 异常（${reason}），自动无缝回退至 ${fallbackModel} 继续写信...`
      );
      const fb = await writeWithWriterRole(
        finalPrompt,
        fallbackModel,
        onProgress,
        settings.firstTokenTimeoutSec
      );
      letterMarkdown = fb.text;
      actualModel = fb.model;
    } else {
      throw primaryErr;
    }
  }

  // Step 2.5：可选自动生图插画（单张失败静默跳过并清理占位符，绝不阻塞整封信）
  let illustrations: LetterIllustration[] = [];
  if (enableIllustrations) {
    try {
      const illRes = await illustrateLetterMarkdown(letterMarkdown, {
        templateId: template.id,
        maxImages: 2,
        language,
        onProgress,
      });
      letterMarkdown = illRes.markdown;
      illustrations = illRes.images;
    } catch (illErr) {
      onProgress?.(
        "illustrate",
        `自动插画已跳过（${illErr instanceof Error ? illErr.message : String(illErr)}）`
      );
      letterMarkdown = letterMarkdown.replace(/!\[[^\]]*\]\(ai-image:[^)]+\)/gi, "").replace(/\n{3,}/g, "\n\n").trim();
    }
  } else {
    letterMarkdown = letterMarkdown.replace(/!\[[^\]]*\]\(ai-image:[^)]+\)/gi, "").replace(/\n{3,}/g, "\n\n").trim();
  }

  const generatedAt = new Date().toISOString();
  const langMdPath = path.join(REPORTS_DIR, `letter-2026-${language}.md`);
  const langHtmlPath = path.join(REPORTS_DIR, `letter-2026-${language}.html`);
  const zhBackupMdPath = path.join(REPORTS_DIR, "letter-2026-zh.md");
  const zhBackupHtmlPath = path.join(REPORTS_DIR, "letter-2026-zh.html");

  // Step 3：双语并存保护——覆盖主文件前若中文定版尚未备份，先自动留存 zh 版本
  onProgress?.("export", `正在按「${template.name}」渲染信纸 HTML 并归档至 Postgres...`);
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  if (fs.existsSync(LETTER_MD_PATH) && !fs.existsSync(zhBackupMdPath)) {
    const prevMd = fs.readFileSync(LETTER_MD_PATH, "utf-8");
    if (isChineseText(prevMd)) {
      fs.copyFileSync(LETTER_MD_PATH, zhBackupMdPath);
      if (fs.existsSync(LETTER_HTML_PATH) && !fs.existsSync(zhBackupHtmlPath)) {
        fs.copyFileSync(LETTER_HTML_PATH, zhBackupHtmlPath);
      }
      onProgress?.("export", "已自动备份现有中文定版长信至 reports/letter-2026-zh.{md,html}");
    }
  }

  fs.writeFileSync(LETTER_MD_PATH, letterMarkdown, "utf-8");
  fs.writeFileSync(langMdPath, letterMarkdown, "utf-8");

  const html = renderTemplateLetterHtml({
    letterMarkdown,
    template,
    model: actualModel,
    generatedAt,
    totalSources: corpus.totalSourcesExtracted || 0,
    totalProjects: dossier.coverage.totalProjects,
    totalItems: corpus.totalItems || 0,
    dateRange,
    dossierSummary: dossier,
  });
  fs.writeFileSync(LETTER_HTML_PATH, html, "utf-8");
  fs.writeFileSync(langHtmlPath, html, "utf-8");

  // Step 4：归档 Postgres
  let savedToDb = false;
  let id: string | undefined;
  try {
    const dbRes = await saveLetterToPostgres({
      year: corpus.year || 2026,
      model: language === "en" ? `${actualModel}:en` : actualModel,
      totalSources: corpus.totalSourcesExtracted || 0,
      totalProjects: dossier.coverage.totalProjects,
      totalItems: corpus.totalItems || 0,
      letterMarkdown,
    });
    savedToDb = dbRes.saved;
    id = dbRes.id;
  } catch (dbErr) {
    onProgress?.(
      "export",
      `本地文件已导出，但写入 Postgres 失败：${dbErr instanceof Error ? dbErr.message : String(dbErr)}`
    );
  }

  const sizeText =
    language === "en"
      ? `${letterMarkdown.trim().split(/\s+/).filter(Boolean).length} words`
      : `约 ${letterMarkdown.replace(/\s+/g, "").length} 字`;
  onProgress?.("done", `2026 年度长信已完成（语言：${language}，模板：${template.name}，模型：${actualModel}，${sizeText}）`);

  return {
    id,
    model: actualModel,
    mapModel,
    templateId: template.id,
    templateName: template.name,
    language,
    illustrations,
    generatedAt,
    totalSources: corpus.totalSourcesExtracted || 0,
    totalProjects: dossier.coverage.totalProjects,
    totalItems: corpus.totalItems || 0,
    dateRange,
    letterMarkdown,
    dossierSummary: dossier,
    mdPath: LETTER_MD_PATH,
    htmlPath: LETTER_HTML_PATH,
    langMdPath,
    langHtmlPath,
    savedToDb,
  };
}
