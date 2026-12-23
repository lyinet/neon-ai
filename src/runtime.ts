// 跨平台运行时辅助工具（Python 探测、自动空闲端口、浏览器打开与环境自检）

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface PythonCommand {
  command: string;
  prefixArgs: string[];
  version: string;
  available: boolean;
}

export interface DoctorCheckItem {
  id: string;
  label: string;
  ok: boolean;
  optional?: boolean;
  detail: string;
}

export interface DoctorReport {
  ok: boolean;
  platform: string;
  arch: string;
  nodeVersion: string;
  projectRoot: string;
  python: PythonCommand;
  checks: DoctorCheckItem[];
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(currentDir, "..");

let cachedPython: PythonCommand | null = null;

// 跨平台探测可用的 Python 3 解释器（带结果缓存）
export function resolvePythonCommand(forceRefresh = false): PythonCommand {
  if (cachedPython && !forceRefresh) {
    return cachedPython;
  }

  const isWin = process.platform === "win32";
  const candidates: Array<{ command: string; prefixArgs: string[] }> = isWin
    ? [
        { command: "python", prefixArgs: [] },
        { command: "py", prefixArgs: ["-3"] },
        { command: "python3", prefixArgs: [] },
      ]
    : [
        { command: "python3", prefixArgs: [] },
        { command: "python", prefixArgs: [] },
      ];

  for (const cand of candidates) {
    try {
      const res = spawnSync(cand.command, [...cand.prefixArgs, "--version"], {
        encoding: "utf-8",
        timeout: 5_000,
        windowsHide: true,
      });
      if (res.error || res.status !== 0) continue;
      const out = `${res.stdout || ""}${res.stderr || ""}`.trim();
      if (/Python\s+3\.\d+/i.test(out)) {
        cachedPython = {
          command: cand.command,
          prefixArgs: cand.prefixArgs,
          version: out.split(/\r?\n/)[0].trim(),
          available: true,
        };
        return cachedPython;
      }
    } catch {
      // 继续尝试下一个候选解释器
    }
  }

  cachedPython = {
    command: isWin ? "python" : "python3",
    prefixArgs: [],
    version: "",
    available: false,
  };
  return cachedPython;
}

// 探测单个端口是否可用
function isPortFree(port: number, host?: string): Promise<boolean> {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once("error", () => resolve(false));
    tester.once("listening", () => {
      tester.close(() => resolve(true));
    });
    if (host) {
      tester.listen(port, host);
    } else {
      tester.listen(port);
    }
  });
}

// 从 preferredPort 开始自动探测空闲端口（若占用最多顺延 30 个）
export async function findAvailablePort(
  preferredPort = 3000,
  host?: string,
  maxAttempts = 31
): Promise<number> {
  const start = Math.max(1024, Math.min(65500, Math.floor(Number(preferredPort) || 3000)));
  for (let offset = 0; offset < maxAttempts; offset += 1) {
    const candidate = start + offset;
    if (await isPortFree(candidate, host)) {
      return candidate;
    }
  }
  throw new Error(`端口 ${start} ~ ${start + maxAttempts - 1} 均被占用，请用 --port 指定其他端口`);
}

// 跨平台无阻塞打开默认浏览器（严格校验 http/https URL）
export function openBrowserUrl(url: string): boolean {
  if (!/^https?:\/\/[^\s"'`<>]+$/i.test(url)) {
    return false;
  }
  try {
    let child;
    if (process.platform === "darwin") {
      child = spawn("open", [url], { detached: true, stdio: "ignore" });
    } else if (process.platform === "win32") {
      child = spawn("cmd", ["/c", "start", "", url], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
    } else {
      child = spawn("xdg-open", [url], { detached: true, stdio: "ignore" });
    }
    child.on("error", () => {
      // 无 GUI 环境忽略打开浏览器错误
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

// 执行全链路环境体检（Node、Python 3、dist 构建、语料档案、AI 配置与可安装 Skill 客户端目录）
export function runDoctorCheck(): DoctorReport {
  const checks: DoctorCheckItem[] = [];
  const nodeMajor = Number(process.versions.node.split(".")[0] || 0);
  checks.push({
    id: "node",
    label: "Node.js 运行时",
    ok: nodeMajor >= 18,
    detail: `v${process.versions.node}（要求 >= 18.0.0）`,
  });

  const python = resolvePythonCommand(true);
  checks.push({
    id: "python",
    label: "Python 3 扫描引擎",
    ok: python.available,
    detail: python.available
      ? `${python.command}${python.prefixArgs.length ? " " + python.prefixArgs.join(" ") : ""} (${python.version})`
      : "未检测到 Python 3（扫描与 Skill ZIP 打包需要 Python 3）",
  });

  const distFiles = ["cli.js", "server.js", "mcp-server.js", "render-cli.js"];
  const missingDist = distFiles.filter((f) => !fs.existsSync(path.join(PROJECT_ROOT, "dist", f)));
  checks.push({
    id: "dist",
    label: "TypeScript 构建产物 (dist/)",
    ok: missingDist.length === 0,
    detail:
      missingDist.length === 0
        ? "cli.js / server.js / mcp-server.js / render-cli.js 全部就绪"
        : `缺少：${missingDist.join(", ")}（请运行 npm run build）`,
  });

  const corpusPath = path.join(PROJECT_ROOT, "data", "full-corpus.json");
  const dossierPath = path.join(PROJECT_ROOT, "data", "memory-dossier-2026.json");
  const letterZhPath = path.join(PROJECT_ROOT, "reports", "letter-2026-zh.md");
  const letterEnPath = path.join(PROJECT_ROOT, "reports", "letter-2026-en.md");
  const letterMainPath = path.join(PROJECT_ROOT, "reports", "letter-2026.md");
  const dataParts: string[] = [];
  if (fs.existsSync(corpusPath)) dataParts.push("full-corpus.json");
  if (fs.existsSync(dossierPath)) dataParts.push("memory-dossier-2026.json");
  if (fs.existsSync(letterZhPath)) dataParts.push("letter-2026-zh.md");
  if (fs.existsSync(letterEnPath)) dataParts.push("letter-2026-en.md");
  if (fs.existsSync(letterMainPath) && !fs.existsSync(letterZhPath) && !fs.existsSync(letterEnPath)) {
    dataParts.push("letter-2026.md");
  }
  checks.push({
    id: "data",
    label: "本机语料与年度信件",
    ok: fs.existsSync(corpusPath),
    optional: true,
    detail: dataParts.length > 0 ? `已存在：${dataParts.join("、")}` : "尚未扫描（启动后可在网页点击扫描或运行 --scan）",
  });

  const hasNeon = Boolean(process.env.NEON_AI_GATEWAY_TOKEN && process.env.NEON_AI_GATEWAY_BASE_URL);
  const settingsPath = path.join(PROJECT_ROOT, "data", "settings.json");
  let hasCustomProvider = false;
  if (fs.existsSync(settingsPath)) {
    try {
      const s = JSON.parse(fs.readFileSync(settingsPath, "utf-8")) as Record<string, { provider?: string; apiKey?: string }>;
      hasCustomProvider = ["writer", "mapper", "template"].some(
        (k) => s[k] && s[k].provider && s[k].provider !== "neon" && Boolean(s[k].apiKey)
      );
    } catch {
      // 忽略解析异常
    }
  }
  checks.push({
    id: "ai",
    label: "AI 模型连接（可选）",
    ok: hasNeon || hasCustomProvider,
    optional: true,
    detail: hasNeon
      ? "已配置 Neon AI Gateway 凭证"
      : hasCustomProvider
        ? "已在设置中配置自定义 AI Provider"
        : "未配置 API Key（仍可零 API Key 借 WorkBuddy/豆包/MCP 写信）",
  });

  const home = os.homedir();
  const skillDirs = [
    path.join(".workbuddy", "skills"),
    path.join(".claude", "skills"),
    path.join(".codex", "skills"),
    path.join(".agents", "skills"),
    path.join(".cursor", "skills"),
    path.join(".gemini", "antigravity", "skills"),
    path.join(".opencode", "skills"),
  ];
  const existingDirs = skillDirs.filter((rel) => fs.existsSync(path.join(home, rel)));
  const installedCount = skillDirs.filter((rel) =>
    fs.existsSync(path.join(home, rel, "year-in-ai-letter", "SKILL.md"))
  ).length;
  checks.push({
    id: "skills",
    label: "Agent Skill 客户端目录",
    ok: existingDirs.length > 0,
    optional: true,
    detail: `检测到 ${existingDirs.length}/${skillDirs.length} 个客户端目录，已安装 ${installedCount} 处`,
  });

  const coreOk = checks.filter((c) => !c.optional).every((c) => c.ok);
  return {
    ok: coreOk,
    platform: process.platform,
    arch: process.arch,
    nodeVersion: `v${process.versions.node}`,
    projectRoot: PROJECT_ROOT,
    python,
    checks,
  };
}

// 格式化体检报告为清晰的终端文本
export function formatDoctorReport(report: DoctorReport): string {
  const lines = [
    "=== 2026 岁末来信 · 环境体检报告 (Doctor) ===",
    `系统环境：${report.platform} / ${report.arch} | Node ${report.nodeVersion}`,
    `项目目录：${report.projectRoot}`,
    "",
  ];
  for (const c of report.checks) {
    const icon = c.ok ? "✅" : c.optional ? "ℹ️" : "❌";
    lines.push(`${icon} ${c.label}：${c.detail}`);
  }
  lines.push("");
  lines.push(
    report.ok
      ? "🎉 核心依赖全部就绪，可直接运行 node dist/cli.js 启动手札工坊。"
      : "⚠️ 部分核心依赖缺失，请按上述提示补齐后重试。"
  );
  return lines.join("\n");
}
