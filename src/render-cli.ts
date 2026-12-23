#!/usr/bin/env node
// Skill 专用命令行信纸渲染入口：支持宿主 AI 零 API Key 写完 Markdown 后直接渲染艺术信纸并归档

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "./env.js";
import { getSql } from "./db.js";
import { illustrateLetterMarkdown } from "./letter-pipeline.js";
import { getTemplateById, listTemplates, renderTemplateLetterHtml } from "./templates.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(currentDir, "..");
const CORPUS_PATH = path.join(PROJECT_ROOT, "data", "full-corpus.json");
const REPORTS_DIR = path.join(PROJECT_ROOT, "reports");
const LETTER_MD_PATH = path.join(REPORTS_DIR, "letter-2026.md");
const LETTER_HTML_PATH = path.join(REPORTS_DIR, "letter-2026.html");

interface CliArgs {
  input: string;
  templateId: string;
  source: string;
  illustrate: boolean;
  listTemplatesOnly: boolean;
  help: boolean;
}

function printHelp(): void {
  console.log(`用法: node dist/render-cli.js [选项]

选项:
  --input <file.md|->   必填（除非使用 --list-templates）：长信 Markdown 文件路径，传 "-" 从 stdin 读取
  --template <id>       信纸模板 ID（默认 cn-guofeng，可用 --list-templates 查看全部）
  --source <name>       撰写来源名称（如 WorkBuddy / 豆包 / Claude Code，默认 Host-AI）
  --illustrate          可选：调用生图 AI 为长信自动绘制并嵌入专属插画
  --list-templates      仅列出全部内置与自定义信纸模板，不修改任何报告文件
  -h, --help            显示帮助信息`);
}

function parseCliArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    input: "",
    templateId: "cn-guofeng",
    source: "Host-AI",
    illustrate: false,
    listTemplatesOnly: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "-h" || token === "--help") {
      args.help = true;
    } else if (token === "--list-templates") {
      args.listTemplatesOnly = true;
    } else if (token === "--illustrate") {
      args.illustrate = true;
    } else if (token === "--input" && i + 1 < argv.length) {
      args.input = argv[++i];
    } else if (token === "--template" && i + 1 < argv.length) {
      args.templateId = argv[++i];
    } else if (token === "--source" && i + 1 < argv.length) {
      args.source = argv[++i];
    } else {
      throw new Error(`未知或缺少参数值的选项：${token}`);
    }
  }
  return args;
}

// 从文件或 stdin 读取长信 Markdown 正文
function readMarkdownInput(inputArg: string): string {
  if (!inputArg) {
    throw new Error("请通过 --input <file.md|-> 指定长信 Markdown 来源");
  }
  if (inputArg === "-") {
    return fs.readFileSync(0, "utf-8");
  }
  const absPath = path.resolve(inputArg);
  if (!fs.existsSync(absPath)) {
    throw new Error(`找不到输入文件：${absPath}`);
  }
  return fs.readFileSync(absPath, "utf-8");
}

// 读取本地全盘语料摘要元数据（若不存在则返回温和默认值）
function loadCorpusStats(): {
  totalSources: number;
  totalProjects: number;
  totalItems: number;
  dateRange: { min: string; max: string };
} {
  const fallback = {
    totalSources: 1,
    totalProjects: 0,
    totalItems: 0,
    dateRange: { min: "2026-01-01", max: new Date().toISOString().slice(0, 10) },
  };
  if (!fs.existsSync(CORPUS_PATH)) return fallback;
  try {
    const parsed = JSON.parse(fs.readFileSync(CORPUS_PATH, "utf-8"));
    return {
      totalSources: Number(parsed?.totalSourcesExtracted) || 1,
      totalProjects: Number(parsed?.totalProjects) || 0,
      totalItems: Number(parsed?.totalItems) || 0,
      dateRange: {
        min: String(parsed?.dateRange?.min || fallback.dateRange.min),
        max: String(parsed?.dateRange?.max || fallback.dateRange.max),
      },
    };
  } catch {
    return fallback;
  }
}

// 尝试归档至 Postgres annual_reports 表（无数据库配置或网络异常时优雅跳过）
async function tryArchiveToDb(params: {
  modelLabel: string;
  totalSources: number;
  totalProjects: number;
  totalItems: number;
  markdown: string;
}): Promise<{ saved: boolean; id?: string; reason?: string }> {
  if (!process.env.DATABASE_URL) {
    return { saved: false, reason: "未配置 DATABASE_URL，已跳过数据库归档" };
  }
  try {
    const sql = getSql();
    if (!sql) {
      return { saved: false, reason: "数据库连接未初始化，已跳过数据库归档" };
    }
    await sql`
      CREATE TABLE IF NOT EXISTS annual_reports (
        id BIGSERIAL PRIMARY KEY,
        year INT NOT NULL,
        model TEXT NOT NULL,
        total_agents INT NOT NULL DEFAULT 0,
        total_sessions INT NOT NULL DEFAULT 0,
        total_messages INT NOT NULL DEFAULT 0,
        markdown_report TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    const rows = (await sql`
      INSERT INTO annual_reports (year, model, total_agents, total_sessions, total_messages, markdown_report)
      VALUES (
        2026,
        ${params.modelLabel},
        ${params.totalSources},
        ${params.totalProjects},
        ${params.totalItems},
        ${params.markdown}
      )
      RETURNING id
    `) as Array<{ id: string | number }>;
    return { saved: true, id: rows[0]?.id !== undefined ? String(rows[0].id) : undefined };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { saved: false, reason: `数据库暂不可用（已优雅跳过）：${msg}` };
  }
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  // 仅列模板，绝不触碰现有报告
  if (args.listTemplatesOnly) {
    const templates = listTemplates();
    console.log(`可用信纸模板（共 ${templates.length} 套）：`);
    for (const t of templates) {
      const tag = t.builtin ? "内置" : "自定义";
      console.log(`  - ${t.id.padEnd(16)} [${t.locale}|${tag}] ${t.name}（${t.category}）— ${t.description}`);
    }
    return;
  }

  let markdown = readMarkdownInput(args.input).trim();
  if (markdown.length < 20) {
    throw new Error("输入长信正文过短（不足 20 字符），请检查输入文件或管道内容");
  }

  const tpl = getTemplateById(args.templateId);
  const stats = loadCorpusStats();
  const generatedAt = new Date().toISOString();
  const modelLabel = `skill:${args.source}`;

  let imageCount = 0;
  if (args.illustrate) {
    console.log(`[插画] 正在为长信绘制专属插图（模板：${tpl.name}）...`);
    const illustrated = await illustrateLetterMarkdown(markdown, {
      templateId: tpl.id,
      maxImages: 2,
      onProgress: (_stage, detail) => console.log(`[插画] ${detail}`),
    });
    markdown = illustrated.markdown;
    imageCount = illustrated.images.length;
  }

  const html = renderTemplateLetterHtml({
    letterMarkdown: markdown,
    template: tpl,
    model: modelLabel,
    generatedAt,
    totalSources: stats.totalSources,
    totalProjects: stats.totalProjects,
    totalItems: stats.totalItems,
    dateRange: stats.dateRange,
  });

  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  fs.writeFileSync(LETTER_MD_PATH, markdown, "utf-8");
  fs.writeFileSync(LETTER_HTML_PATH, html, "utf-8");

  const dbRes = await tryArchiveToDb({
    modelLabel,
    totalSources: stats.totalSources,
    totalProjects: stats.totalProjects,
    totalItems: stats.totalItems,
    markdown,
  });

  const port = process.env.PORT || "3000";
  const previewUrl = `http://localhost:${port}/reports/letter-2026.html?template=${encodeURIComponent(tpl.id)}`;

  console.log("=== 信纸渲染与归档完成 ===");
  console.log(`模板: ${tpl.name} (${tpl.id}) | 来源: ${args.source} | 插图: ${imageCount} 张`);
  console.log(`Markdown: ${LETTER_MD_PATH}`);
  console.log(`HTML 信纸: ${LETTER_HTML_PATH}`);
  console.log(`预览地址: ${previewUrl}`);
  if (dbRes.saved) {
    console.log(`数据库归档: 成功 (annual_reports id=${dbRes.id ?? "-"})`);
  } else {
    console.log(`数据库归档: ${dbRes.reason}`);
  }
}

main().catch((err) => {
  console.error(`[渲染失败] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
