#!/usr/bin/env node
// 2026 岁末来信 · 跨平台统一 CLI 启动入口（支持自动选端口、开浏览器、体检、扫描与 MCP 模式）

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  findAvailablePort,
  formatDoctorReport,
  openBrowserUrl,
  runDoctorCheck,
} from "./runtime.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(currentDir, "..");

interface CliFlags {
  port?: number;
  noOpen: boolean;
  welcome: boolean;
  lang?: "zh" | "en";
  doctor: boolean;
  mcp: boolean;
  scan: boolean;
  help: boolean;
  version: boolean;
}

function readPackageVersion(): string {
  try {
    const pkgPath = path.join(PROJECT_ROOT, "package.json");
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8")) as { version?: string };
    return pkg.version || "1.0.0";
  } catch {
    return "1.0.0";
  }
}

function parseLang(val?: string): "zh" | "en" | undefined {
  const low = String(val || "").trim().toLowerCase();
  if (low === "en" || low === "english") return "en";
  if (low === "zh" || low === "cn" || low === "chinese") return "zh";
  return undefined;
}

function parseCliArgs(argv: string[]): CliFlags {
  const flags: CliFlags = {
    noOpen: false,
    welcome: false,
    doctor: false,
    mcp: false,
    scan: false,
    help: false,
    version: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--no-open") {
      flags.noOpen = true;
    } else if (arg === "--welcome") {
      flags.welcome = true;
    } else if (arg === "--doctor") {
      flags.doctor = true;
    } else if (arg === "--mcp") {
      flags.mcp = true;
    } else if (arg === "--scan") {
      flags.scan = true;
    } else if (arg === "--help" || arg === "-h") {
      flags.help = true;
    } else if (arg === "--version" || arg === "-v") {
      flags.version = true;
    } else if (arg === "--port" && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n >= 1 && n <= 65535) flags.port = Math.floor(n);
    } else if (arg.startsWith("--port=")) {
      const n = Number(arg.slice("--port=".length));
      if (Number.isFinite(n) && n >= 1 && n <= 65535) flags.port = Math.floor(n);
    } else if (arg === "--lang" && argv[i + 1]) {
      flags.lang = parseLang(argv[++i]);
    } else if (arg.startsWith("--lang=")) {
      flags.lang = parseLang(arg.slice("--lang=".length));
    }
  }

  return flags;
}

function printHelp(): void {
  const version = readPackageVersion();
  console.log(`2026 岁末来信 · 私人手札工坊 (Year in AI Letter) v${version}

用法 / Usage:
  node dist/cli.js [选项]

选项 / Options:
  --port <n>       指定首选端口（默认 3000，被占用时自动顺延空闲端口）
  --no-open        启动后不自动打开默认浏览器
  --welcome        打开浏览器时直接展示双语欢迎引导页 (?welcome=1)
  --lang <zh|en>   启动界面默认语言（zh 或 en）
  --doctor         运行跨平台环境体检（Node / Python 3 / 构建 / 语料 / Skill）
  --scan           执行一次全盘只读脱敏记忆扫描（scripts/extract_full.py）
  --mcp            以标准 stdio MCP Server 模式运行
  -v, --version    查看版本号
  -h, --help       查看帮助信息`);
}

function printStartupBanner(url: string, port: number, preferredPort: number, lang?: "zh" | "en"): void {
  const isEn = lang === "en";
  const line = "────────────────────────────────────────────────────────";
  console.log("");
  console.log(line);
  if (isEn) {
    console.log("  Year in AI Letter · Private Stationery Workshop");
    console.log(`  Open in browser : ${url}`);
    if (port !== preferredPort) {
      console.log(`  Note            : Port ${preferredPort} busy, switched to ${port}`);
    }
    console.log("  Stop server     : Press Ctrl + C");
  } else {
    console.log("  2026 岁末来信 · 私人手札工坊已启动");
    console.log(`  访问地址 : ${url}`);
    if (port !== preferredPort) {
      console.log(`  端口提示 : 首选端口 ${preferredPort} 已被占用，已自动切换至 ${port}`);
    }
    console.log("  停止服务 : 在此窗口按 Ctrl + C 即可安全退出");
  }
  console.log(line);
  console.log("");
}

async function main(): Promise<void> {
  const flags = parseCliArgs(process.argv.slice(2));

  if (flags.help) {
    printHelp();
    return;
  }

  if (flags.version) {
    console.log(readPackageVersion());
    return;
  }

  if (flags.mcp) {
    // 必须最先进入 mcp-server，在 dotenv 加载前隔离 stdout
    await import("./mcp-server.js");
    return;
  }

  await import("./env.js");

  if (flags.doctor) {
    const report = runDoctorCheck();
    console.log(formatDoctorReport(report));
    return;
  }

  if (flags.scan) {
    const { runFullExtraction } = await import("./letter-pipeline.js");
    const startedAt = Date.now();
    await runFullExtraction((stage, detail) => {
      const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1).padStart(5, " ");
      console.log(`[${elapsed}s] [${stage}] ${detail}`);
    });
    console.log("\n✅ 扫描完成！现在可运行 node dist/cli.js 打开手札工坊阅读或写信。");
    return;
  }

  const preferredPort = flags.port ?? (Number(process.env.PORT) || 3000);
  const port = await findAvailablePort(preferredPort);
  const { startServer } = await import("./server.js");
  const started = await startServer({ port, quiet: true });

  const params = new URLSearchParams();
  if (flags.welcome) params.set("welcome", "1");
  if (flags.lang) params.set("lang", flags.lang);
  const query = params.toString();
  const displayUrl = query ? `${started.url}/?${query}` : started.url;

  printStartupBanner(displayUrl, started.port, preferredPort, flags.lang);

  if (!flags.noOpen) {
    const opened = openBrowserUrl(displayUrl);
    if (!opened) {
      console.log(`提示：未能自动打开浏览器，请手动访问 ${displayUrl}`);
    }
  }

  const shutdown = () => {
    started.server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2_000).unref();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(`启动失败：${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
