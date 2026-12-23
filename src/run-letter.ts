// 2026 年度长信 CLI 入口脚本：支持 --skip-extract、--model、--map-model、--fallback-model、--template、--lang、--sources、--exclude

import { runLetterPipeline } from "./letter-pipeline.js";

interface CliArgs {
  skipExtract: boolean;
  reuseDossier: boolean;
  enableIllustrations?: boolean;
  model?: string;
  mapModel?: string;
  fallbackModel?: string;
  templateId?: string;
  language?: "zh" | "en";
  selectedSources?: string[];
  excludeSources?: string[];
  help: boolean;
}

function splitCsv(val: string): string[] | undefined {
  const arr = val
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return arr.length ? arr : undefined;
}

function parseLang(val: string): "zh" | "en" | undefined {
  const low = val.trim().toLowerCase();
  if (low === "en" || low === "english") return "en";
  if (low === "zh" || low === "cn" || low === "chinese") return "zh";
  return undefined;
}

// 解析命令行参数
function parseArgs(argv: string[]): CliArgs {
  const parsed: CliArgs = { skipExtract: false, reuseDossier: false, help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--skip-extract") {
      parsed.skipExtract = true;
    } else if (arg === "--reuse-dossier") {
      parsed.reuseDossier = true;
    } else if (arg === "--illustrate") {
      parsed.enableIllustrations = true;
    } else if (arg === "--no-illustrate") {
      parsed.enableIllustrations = false;
    } else if (arg === "--help" || arg === "-h") {
      parsed.help = true;
    } else if (arg === "--model" && argv[i + 1]) {
      parsed.model = argv[++i];
    } else if (arg.startsWith("--model=")) {
      parsed.model = arg.slice("--model=".length);
    } else if (arg === "--map-model" && argv[i + 1]) {
      parsed.mapModel = argv[++i];
    } else if (arg.startsWith("--map-model=")) {
      parsed.mapModel = arg.slice("--map-model=".length);
    } else if (arg === "--fallback-model" && argv[i + 1]) {
      parsed.fallbackModel = argv[++i];
    } else if (arg.startsWith("--fallback-model=")) {
      parsed.fallbackModel = arg.slice("--fallback-model=".length);
    } else if (arg === "--template" && argv[i + 1]) {
      parsed.templateId = argv[++i];
    } else if (arg.startsWith("--template=")) {
      parsed.templateId = arg.slice("--template=".length);
    } else if (arg === "--lang" && argv[i + 1]) {
      parsed.language = parseLang(argv[++i]);
    } else if (arg.startsWith("--lang=")) {
      parsed.language = parseLang(arg.slice("--lang=".length));
    } else if (arg === "--sources" && argv[i + 1]) {
      parsed.selectedSources = splitCsv(argv[++i]);
    } else if (arg.startsWith("--sources=")) {
      parsed.selectedSources = splitCsv(arg.slice("--sources=".length));
    } else if (arg === "--exclude" && argv[i + 1]) {
      parsed.excludeSources = splitCsv(argv[++i]);
    } else if (arg.startsWith("--exclude=")) {
      parsed.excludeSources = splitCsv(arg.slice("--exclude=".length));
    }
  }

  return parsed;
}

function printHelp(): void {
  console.log(`用法：node dist/run-letter.js [选项]

选项：
  --skip-extract              跳过重新扫描，直接复用现有 data/full-corpus.json
  --reuse-dossier             复用现有 data/memory-dossier-2026.json，跳过重复 Map 建档
  --illustrate                强制开启专属 AI 插画生成
  --no-illustrate             强制关闭专属 AI 插画生成
  --model <model_id>          覆盖最终写信模型（默认取 settings.writer.model）
  --map-model <model_id>      覆盖 Map 记忆建档模型（默认取 settings.mapper.model）
  --fallback-model <id>       覆盖 Neon 主模型超时/429 时的回退模型
  --template <template_id>    指定信纸模板 ID（如 cn-guofeng / cn-gaozhi / en-parchment / en-kraft）
  --lang <zh|en>              指定写信输出语言（默认取 settings.defaultLanguage）
  --sources "A,B,C"           仅扫描并纳入指定数据源（逗号分隔）
  --exclude "X,Y"             排除指定数据源（逗号分隔）
  -h, --help                  查看帮助信息`);
}

function formatDuration(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const startedAt = Date.now();
  console.log("=== 2026 年度长信 · 多模型与模板化 Map-Reduce 生成管线 ===");

  const result = await runLetterPipeline({
    skipExtract: args.skipExtract,
    reuseDossier: args.reuseDossier,
    enableIllustrations: args.enableIllustrations,
    model: args.model,
    mapModel: args.mapModel,
    fallbackModel: args.fallbackModel,
    templateId: args.templateId,
    language: args.language,
    selectedSources: args.selectedSources,
    excludeSources: args.excludeSources,
    onProgress: (stage, detail) => {
      const elapsed = formatDuration(Date.now() - startedAt).padStart(6, " ");
      console.log(`[${elapsed}] [${stage}] ${detail}`);
    },
  });

  const totalDuration = formatDuration(Date.now() - startedAt);
  const countLabel =
    result.language === "en"
      ? `${result.letterMarkdown.trim().split(/\s+/).filter(Boolean).length} words`
      : `约 ${result.letterMarkdown.replace(/\s+/g, "").length} 字`;

  console.log("\n✅ 2026 年度长信生成完毕！");
  console.log(`- 总耗时：${totalDuration}`);
  console.log(`- 信纸模板：${result.templateName}（${result.templateId}） | 语言：${result.language}`);
  console.log(`- 实际写信模型：${result.model}（Map 建档模型：${result.mapModel}）`);
  console.log(
    `- 记忆覆盖：${result.totalSources} 个数据源 / ${result.totalProjects} 个核心项目 / ${result.totalItems} 条记忆记录`
  );
  console.log(
    `- 档案结构：${result.dossierSummary.projectCards.length} 张项目记忆卡 + ${result.dossierSummary.monthCards.length} 张月度时间线卡`
  );
  console.log(`- 时间跨度：${result.dateRange.min || "未知"} ~ ${result.dateRange.max || "未知"}`);
  console.log(`- 信件篇幅：${countLabel}`);
  console.log(`- 插画数量：${result.illustrations.length} 张`);
  if (result.illustrations.length > 0) {
    for (const img of result.illustrations) {
      console.log(`  · ${img.url} (${img.caption})`);
    }
  }
  console.log(`- Markdown 路径：${result.mdPath}（分语种：${result.langMdPath}）`);
  console.log(`- HTML 信纸路径：${result.htmlPath}（分语种：${result.langHtmlPath}）`);
  console.log(
    `- Postgres 归档：${result.savedToDb ? `成功（id=${result.id ?? "unknown"}）` : "未写入（未配置 DATABASE_URL 或写入异常）"}`
  );
}

main().catch((err) => {
  console.error(`\n❌ 生成失败：${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
