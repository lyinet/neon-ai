// Skill / MCP 集成后端存储层：客户端目录探测、一键安装/卸载、Skill ZIP 打包与 MCP 握手自检

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolvePythonCommand } from "./runtime.js";

export interface SkillTargetInfo {
  id: string;
  name: string;
  nameEn: string;
  skillsDir: string;
  installedPath: string;
  dirExists: boolean;
  installed: boolean;
  hint: string;
  descriptionEn: string;
}

export interface SkillPromptPreset {
  id: string;
  title: string;
  titleEn: string;
  targetApp: string;
  targetAppEn: string;
  badge: string;
  badgeEn: string;
  description: string;
  summaryEn: string;
  prompt: string;
  promptEn: string;
}

export interface McpToolDoc {
  name: string;
  title: string;
  titleEn: string;
  description: string;
  summaryEn: string;
}

export interface IntegrationsOverview {
  projectRoot: string;
  mcpCommand: string;
  mcpArgs: string[];
  mcpConfigs: {
    desktopJson: string;
    claudeCodeCmd: string;
    codexToml: string;
  };
  mcpTools: McpToolDoc[];
  skillTargets: SkillTargetInfo[];
  skillPrompts: SkillPromptPreset[];
  skillAvailable: boolean;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(currentDir, "..");
const SKILL_NAME = "year-in-ai-letter";
const SKILL_SRC_DIR = path.join(PROJECT_ROOT, "skill", SKILL_NAME);
const DIST_MCP_PATH = path.join(PROJECT_ROOT, "dist", "mcp-server.js");

interface TargetDef {
  id: string;
  name: string;
  nameEn: string;
  relDir: string;
  hint: string;
  descriptionEn: string;
}

// 白名单目标客户端 Skill 目录定义
const SKILL_TARGET_DEFS: TargetDef[] = [
  {
    id: "workbuddy",
    name: "WorkBuddy",
    nameEn: "WorkBuddy",
    relDir: path.join(".workbuddy", "skills"),
    hint: "装入后可在 WorkBuddy 对话中直接调用扫描与零 API 写信",
    descriptionEn: "Invoke local read-only memory scanning and zero-API letter writing directly inside WorkBuddy.",
  },
  {
    id: "claude",
    name: "Claude Code",
    nameEn: "Claude Code",
    relDir: path.join(".claude", "skills"),
    hint: "Claude Code 自动发现技能并可执行本机只读扫描",
    descriptionEn: "Auto-discovered by Claude Code for local read-only scanning and letter rendering.",
  },
  {
    id: "codex",
    name: "Codex",
    nameEn: "Codex",
    relDir: path.join(".codex", "skills"),
    hint: "OpenAI Codex CLI 个人技能目录",
    descriptionEn: "Personal skills directory for OpenAI Codex CLI.",
  },
  {
    id: "agents",
    name: "通用 Agents（~/.agents/skills）",
    nameEn: "Universal Agents (~/.agents/skills)",
    relDir: path.join(".agents", "skills"),
    hint: "兼容多款通用 Agent 运行时的共享技能目录",
    descriptionEn: "Shared skills folder compatible across multi-agent CLI runtimes.",
  },
  {
    id: "cursor",
    name: "Cursor",
    nameEn: "Cursor",
    relDir: path.join(".cursor", "skills"),
    hint: "Cursor Agent 技能目录",
    descriptionEn: "Skills directory for Cursor Agent workflows.",
  },
  {
    id: "antigravity",
    name: "Antigravity",
    nameEn: "Antigravity",
    relDir: path.join(".gemini", "antigravity", "skills"),
    hint: "Google Antigravity 个人技能目录",
    descriptionEn: "Personal skills directory for Google Antigravity.",
  },
  {
    id: "opencode",
    name: "OpenCode",
    nameEn: "OpenCode",
    relDir: path.join(".opencode", "skills"),
    hint: "OpenCode 客户端技能目录",
    descriptionEn: "Skills directory for the OpenCode client.",
  },
];

const TARGET_MAP = new Map<string, TargetDef>(SKILL_TARGET_DEFS.map((d) => [d.id, d]));

// 6 个 MCP 工具面向用户的中英双语卡片说明
const MCP_TOOL_DOCS: McpToolDoc[] = [
  {
    name: "scan_ai_memories",
    title: "扫描本机 AI 记忆",
    titleEn: "Scan Local AI Memories",
    description: "只读扫描本机多个客户端与 imports/ 目录，自动脱敏并更新 full-corpus.json。",
    summaryEn: "Read-only scan across local AI clients and imports/, applying 15 privacy redaction rules into full-corpus.json.",
  },
  {
    name: "get_memory_context",
    title: "读取年度记忆上下文",
    titleEn: "Get Year Memory Context",
    description: "导出全年脱敏项目、月度脉络与写信提示词，供宿主 AI 零 API Key 直接写信。",
    summaryEn: "Returns redacted projects, monthly timelines, and letter guidance so the host AI can write without extra API keys.",
  },
  {
    name: "import_external_memory",
    title: "导入外部/加密工具记忆",
    titleEn: "Import External Memory",
    description: "将豆包、WorkBuddy、ChatGPT 等整理的 2026 总结安全存入 imports/ 目录。",
    summaryEn: "Safely saves 2026 summaries from Doubao, WorkBuddy, ChatGPT, or other cloud assistants into imports/.",
  },
  {
    name: "list_letter_templates",
    title: "查看信纸模板库",
    titleEn: "List Stationery Templates",
    description: "返回 7 套内置中英文手写体/国风/稿纸/羊皮纸/牛皮纸模板及自定义模板。",
    summaryEn: "Lists all 7 built-in Chinese & Western art-stationery presets plus any custom AI-crafted templates.",
  },
  {
    name: "render_and_save_letter",
    title: "渲染精美信纸并归档",
    titleEn: "Render & Archive Letter",
    description: "把宿主 AI 写好的长信渲染成艺术信纸 HTML，保存本地并尝试归档 Postgres。",
    summaryEn: "Renders the host AI's finished letter into printable art-stationery HTML, saves locally, and archives to Postgres.",
  },
  {
    name: "illustrate_letter",
    title: "为长信绘制专属插图",
    titleEn: "Illustrate Current Letter",
    description: "按当前信纸风格生成 1～3 张氛围插画并嵌入重渲染后的 HTML。",
    summaryEn: "Generates 1-3 bespoke editorial illustrations matching the chosen stationery and re-renders the HTML.",
  },
];

function buildSkillPrompts(): SkillPromptPreset[] {
  return [
    {
      id: "host-write-letter",
      title: "安装 Skill 并直接帮我写 2026 年度长信（零 API Key）",
      titleEn: "Write My 2026 Year-End Letter Directly (Zero API Key)",
      targetApp: "WorkBuddy / 豆包",
      targetAppEn: "WorkBuddy / Doubao",
      badge: "零 API 推荐",
      badgeEn: "Zero-Key Pick",
      description: "适合已登录 WorkBuddy 或豆包等助手的用户，借用宿主 AI 自身模型直接写信并渲染成艺术信纸。",
      summaryEn: "Best if you're already signed into WorkBuddy or Doubao: let the host AI write your letter and render stationery with zero extra API keys.",
      prompt: `请使用 year-in-ai-letter 技能（项目根目录：${PROJECT_ROOT}），在不配置任何额外 API Key 的情况下，帮我完成 2026 年度长信：
1. 先运行只读扫描脚本 python3 "${PROJECT_ROOT}/scripts/extract_full.py"（或调用 scan_ai_memories）；
2. 读取脱敏后的 "${PROJECT_ROOT}/data/full-corpus.json"（若有 memory-dossier-2026.json 一并参考），不要只看最近几天，完整回顾全年项目、五花八门的提问、坚持与疲惫、盲点与高光；
3. 直接由你亲自撰写一封 3000～5000 字的深度中文年度长信（严禁统计工具使用次数、严禁周报/表格腔，重点洞察用 **加粗**，金句用 > 引用），保存到临时文件后执行：
   node "${PROJECT_ROOT}/dist/render-cli.js" --input <临时文件> --template cn-guofeng --source WorkBuddy
4. 完成后告诉我信纸版 HTML 文件路径与本地预览链接。`,
      promptEn: `Use the year-in-ai-letter skill (project root: ${PROJECT_ROOT}) to craft my 2026 Year-End Letter without configuring any extra API keys:
1. Run the read-only scanner: python3 "${PROJECT_ROOT}/scripts/extract_full.py" (or call scan_ai_memories);
2. Read the redacted "${PROJECT_ROOT}/data/full-corpus.json" (and memory-dossier-2026.json if present) across the entire year—covering projects, diverse questions, highs, exhaustion, and blind spots;
3. Write a candid, deeply personal 1,800-2,800 word English Year-End Letter (no tool usage leaderboards or KPI reports; use **bold** for key insights and > blockquotes for resonant lines), save it to a temporary Markdown file, and run:
   node "${PROJECT_ROOT}/dist/render-cli.js" --input <tmp-file> --template en-kraft --source WorkBuddy
4. Share the generated HTML path and local preview URL once finished.`,
    },
    {
      id: "export-standard-data",
      title: "只做标准记忆扫描与导出（输出标准数据）",
      titleEn: "Export Standardized 2026 Memory Summary Only",
      targetApp: "豆包 / WorkBuddy",
      targetAppEn: "Doubao / WorkBuddy",
      badge: "标准数据",
      badgeEn: "Standard Data",
      description: "只让加密或云端客户端整理你 2026 年的真实提问与项目，输出可直接导入本程序的标准 Markdown。",
      summaryEn: "Ask an encrypted or cloud assistant to synthesize your 2026 questions and projects into import-ready Markdown.",
      prompt: `请参考 year-in-ai-letter 的 standard-schema 规范，在不泄露手机号、密码、API Key 等隐私的前提下，完整回顾我们在 2026 年的所有对话记忆，按以下标准 Markdown 格式输出一份可直接导入「2026 岁末来信」小程序的总结（请不要客套寒暄）：

# Source: Doubao

## 1. 这一年我持续推进过的项目与主题
- [YYYY-MM ~ YYYY-MM] 项目/主题名称：核心目标、遇到过的难题与进展

## 2. 全年五花八门的提问与日常碎片（尽量覆盖各月）
- [YYYY-MM] 具体提问、决策纠结、创作灵感、学习探索或设备折腾

## 3. 你的观察、盲点提醒与高光/疲惫瞬间
- 坦诚写出我反复出现的执念、未意识到的盲点以及值得肯定的地方`,
      promptEn: `Following the year-in-ai-letter standard-schema format (and omitting any phone numbers, passwords, or API keys), review all our conversations across 2026 and output a clean Markdown summary ready to import into the Year-End Letter Workshop (skip polite filler):

# Source: Doubao

## 1. Major Projects & Themes Across 2026
- [YYYY-MM ~ YYYY-MM] Project/Theme: core goals, recurring hurdles, and progress

## 2. Diverse Questions & Everyday Fragments (Across Months)
- [YYYY-MM] Concrete questions, decisions, creative ideas, learning detours, or tinkering moments

## 3. Honest Observations, Blind Spots & Turning Points
- Candid notes on recurring tensions, unexamined blind spots, and moments worth celebrating`,
    },
    {
      id: "mcp-one-step",
      title: "接入 MCP 一步生成带手写信纸的年度长信",
      titleEn: "One-Step MCP Workflow With Art Stationery",
      targetApp: "Claude Code / Cursor / Codex",
      targetAppEn: "Claude Code / Cursor / Codex",
      badge: "MCP 联动",
      badgeEn: "MCP Native",
      description: "适合已接入 year-letter-mcp 的桌面或 CLI 编程助手，全自动完成扫描、写信与精美信纸渲染。",
      summaryEn: "For MCP-enabled coding and desktop agents to scan, draft, and render printable art-stationery letters end-to-end.",
      prompt: `请使用已连接的 year-letter-mcp 工具链，一步帮我生成我的 2026 年度长信：
1. 调用 scan_ai_memories 完成全盘只读脱敏扫描；
2. 调用 get_memory_context（language: "zh"）获取全年项目与月度记忆脉络；
3. 调用 list_letter_templates 查看可用的中英文艺术信纸模板（默认推荐 cn-guofeng 国风宣纸笺，也可以选用 cn-gaozhi 经典方格稿纸或 en-parchment 羊皮纸手札）；
4. 由你亲自写一封真诚、有温度、敢说真话的 3000～5000 字年度长信（严禁统计工具使用次数），然后调用 render_and_save_letter 渲染并保存；
5. 把最终的 HTML 文件路径和预览链接发给我。`,
      promptEn: `Use the connected year-letter-mcp tools to generate my 2026 Year-End Letter in one flow:
1. Call scan_ai_memories to run a read-only, privacy-redacted local scan;
2. Call get_memory_context (language: "en") to gather my full-year projects and monthly threads;
3. Call list_letter_templates to inspect available stationery presets (recommend en-kraft or en-parchment for English letters);
4. Write a warm, honest, deeply observant 1,800-2,800 word Year-End Letter (strictly no tool usage counts or KPI tone), then call render_and_save_letter to render and archive it;
5. Send me the generated HTML file path and local preview URL.`,
    },
  ];
}

// 探测本机所有目标客户端 Skill 目录及安装状态
export function listSkillTargets(): SkillTargetInfo[] {
  const home = os.homedir();
  return SKILL_TARGET_DEFS.map((def) => {
    const skillsDir = path.normalize(path.join(home, def.relDir));
    const installedPath = path.normalize(path.join(skillsDir, SKILL_NAME));
    const dirExists = fs.existsSync(skillsDir);
    const installed = fs.existsSync(path.join(installedPath, "SKILL.md"));
    return {
      id: def.id,
      name: def.name,
      nameEn: def.nameEn,
      skillsDir,
      installedPath,
      dirExists,
      installed,
      hint: def.hint,
      descriptionEn: def.descriptionEn,
    };
  });
}

// 递归安全复制目录（仅复制常规文件与子目录）
function copyDirSafe(srcDir: string, destDir: string): void {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirSafe(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
      if (entry.name.endsWith(".sh")) {
        try {
          fs.chmodSync(destPath, 0o755);
        } catch {
          // 忽略不支持 chmod 的平台
        }
      }
    }
  }
}

// 安装 Skill 到指定白名单客户端目录
export function installSkillToTargets(targetIds: string[]): {
  installed: string[];
  failed: Array<{ id: string; error: string }>;
  targets: SkillTargetInfo[];
} {
  const installed: string[] = [];
  const failed: Array<{ id: string; error: string }> = [];

  if (!fs.existsSync(path.join(SKILL_SRC_DIR, "SKILL.md"))) {
    return {
      installed,
      failed: targetIds.map((id) => ({
        id,
        error: `找不到 Skill 源目录：${SKILL_SRC_DIR}`,
      })),
      targets: listSkillTargets(),
    };
  }

  const home = os.homedir();
  const uniqueIds = Array.from(new Set(targetIds.map((id) => String(id || "").trim()).filter(Boolean)));

  for (const id of uniqueIds) {
    const def = TARGET_MAP.get(id);
    if (!def) {
      failed.push({ id, error: "不在允许安装的客户端白名单内" });
      continue;
    }
    try {
      const skillsDir = path.join(home, def.relDir);
      const destDir = path.join(skillsDir, SKILL_NAME);
      const resolvedSkills = path.resolve(skillsDir);
      const resolvedDest = path.resolve(destDir);
      if (!resolvedDest.startsWith(resolvedSkills + path.sep)) {
        throw new Error("目标安装路径越界检查失败");
      }
      if (fs.existsSync(resolvedDest)) {
        fs.rmSync(resolvedDest, { recursive: true, force: true });
      }
      copyDirSafe(SKILL_SRC_DIR, resolvedDest);
      fs.writeFileSync(path.join(resolvedDest, "APP_ROOT.txt"), `${PROJECT_ROOT}\n`, "utf-8");
      installed.push(id);
    } catch (err) {
      failed.push({ id, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return { installed, failed, targets: listSkillTargets() };
}

// 仅允许卸载白名单客户端目录下的 year-in-ai-letter 目录
export function uninstallSkillFromTarget(targetId: string): {
  removed: boolean;
  targets: SkillTargetInfo[];
} {
  const id = String(targetId || "").trim();
  const def = TARGET_MAP.get(id);
  if (!def) {
    throw new Error(`非法或不支持的目标客户端：${id}`);
  }
  const skillsDir = path.resolve(os.homedir(), def.relDir);
  const destDir = path.resolve(skillsDir, SKILL_NAME);
  if (!destDir.startsWith(skillsDir + path.sep) || path.basename(destDir) !== SKILL_NAME) {
    throw new Error("卸载路径越界检查失败");
  }
  if (!fs.existsSync(destDir)) {
    return { removed: false, targets: listSkillTargets() };
  }
  fs.rmSync(destDir, { recursive: true, force: true });
  return { removed: true, targets: listSkillTargets() };
}

// 零依赖使用 python3 内置 zipfile 在内存中打包 Skill ZIP Buffer
export function buildSkillZipBuffer(): Buffer {
  const files: Array<{ arcname: string; absPath?: string; content?: string }> = [
    {
      arcname: `${SKILL_NAME}/SKILL.md`,
      absPath: path.join(SKILL_SRC_DIR, "SKILL.md"),
    },
    {
      arcname: `${SKILL_NAME}/references/standard-schema.md`,
      absPath: path.join(SKILL_SRC_DIR, "references", "standard-schema.md"),
    },
    {
      arcname: `${SKILL_NAME}/install.sh`,
      absPath: path.join(SKILL_SRC_DIR, "install.sh"),
    },
    {
      arcname: `${SKILL_NAME}/APP_ROOT.txt`,
      content: `${PROJECT_ROOT}\n`,
    },
  ];

  for (const f of files) {
    if (f.absPath && !fs.existsSync(f.absPath)) {
      throw new Error(`打包失败，缺少文件：${f.absPath}`);
    }
  }

  const pyScript = `
import io, json, sys, zipfile
spec = json.loads(sys.argv[1])
buf = io.BytesIO()
with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
    for item in spec:
        if "absPath" in item and item["absPath"]:
            zf.write(item["absPath"], item["arcname"])
        else:
            zf.writestr(item["arcname"], item.get("content", ""))
sys.stdout.buffer.write(buf.getvalue())
`;
  const py = resolvePythonCommand();
  if (!py.available) {
    throw new Error("打包 Skill ZIP 失败：未检测到可用的 Python 3 解释器");
  }
  const proc = spawnSync(py.command, [...py.prefixArgs, "-c", pyScript, JSON.stringify(files)], {
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
  if (proc.error) {
    throw new Error(`调用 ${py.command} 打包 ZIP 失败：${proc.error.message}`);
  }
  if (proc.status !== 0) {
    const errText = proc.stderr ? proc.stderr.toString("utf-8").trim() : "未知错误";
    throw new Error(`打包 Skill ZIP 失败（code=${proc.status}）：${errText}`);
  }
  return Buffer.from(proc.stdout);
}

// 汇总集成中心总览（供 GET /api/integrations/overview 返回）
export function getIntegrationsOverview(): IntegrationsOverview {
  const desktopJson = JSON.stringify(
    {
      mcpServers: {
        "year-in-ai-letter": {
          command: "node",
          args: [DIST_MCP_PATH],
        },
      },
    },
    null,
    2
  );
  const claudeCodeCmd = `claude mcp add year-in-ai-letter -- node "${DIST_MCP_PATH}"`;
  const codexToml = `[mcp_servers.year-in-ai-letter]\ncommand = "node"\nargs = ["${DIST_MCP_PATH}"]`;

  return {
    projectRoot: PROJECT_ROOT,
    mcpCommand: "node",
    mcpArgs: [DIST_MCP_PATH],
    mcpConfigs: {
      desktopJson,
      claudeCodeCmd,
      codexToml,
    },
    mcpTools: MCP_TOOL_DOCS,
    skillTargets: listSkillTargets(),
    skillPrompts: buildSkillPrompts(),
    skillAvailable: fs.existsSync(path.join(SKILL_SRC_DIR, "SKILL.md")),
  };
}

// 真实拉起 MCP Server 子进程验证纯净 JSON-RPC 2.0 握手与 tools/list
export async function testMcpServer(): Promise<{
  ok: boolean;
  latencyMs: number;
  serverName?: string;
  serverVersion?: string;
  toolCount: number;
  tools: string[];
  error?: string;
}> {
  const startedAt = Date.now();
  if (!fs.existsSync(DIST_MCP_PATH)) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      toolCount: 0,
      tools: [],
      error: `未找到构建产物 ${DIST_MCP_PATH}，请先运行 npm run build`,
    };
  }

  return await new Promise((resolve) => {
    const child = spawn("node", [DIST_MCP_PATH], {
      cwd: PROJECT_ROOT,
      stdio: ["pipe", "pipe", "pipe"],
      env: process.env,
    });

    let settled = false;
    let stdoutBuf = "";
    let serverName: string | undefined;
    let serverVersion: string | undefined;
    let gotInit = false;

    const finish = (res: {
      ok: boolean;
      serverName?: string;
      serverVersion?: string;
      toolCount: number;
      tools: string[];
      error?: string;
    }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.stdin.end();
        child.kill("SIGTERM");
      } catch {
        // 忽略已退出进程
      }
      resolve({
        ...res,
        latencyMs: Date.now() - startedAt,
      });
    };

    const timer = setTimeout(() => {
      finish({ ok: false, toolCount: 0, tools: [], error: "MCP Server 握手自检超时（>10s）" });
    }, 10_000);

    child.on("error", (err) => {
      finish({ ok: false, toolCount: 0, tools: [], error: `启动 MCP 进程失败：${err.message}` });
    });

    child.stdout.on("data", (chunk: Buffer) => {
      stdoutBuf += chunk.toString("utf-8");
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() ?? "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(line) as Record<string, unknown>;
        } catch {
          finish({
            ok: false,
            toolCount: 0,
            tools: [],
            error: `stdout 混入非 JSON-RPC 杂输出：${line.slice(0, 120)}`,
          });
          return;
        }
        if (parsed.jsonrpc !== "2.0") {
          finish({
            ok: false,
            toolCount: 0,
            tools: [],
            error: "stdout 响应缺少合法的 jsonrpc: \"2.0\" 字段",
          });
          return;
        }
        if (parsed.id === 1 && parsed.result && typeof parsed.result === "object") {
          const r = parsed.result as { serverInfo?: { name?: string; version?: string } };
          serverName = r.serverInfo?.name;
          serverVersion = r.serverInfo?.version;
          gotInit = true;
          child.stdin.write(
            `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`
          );
          child.stdin.write(
            `${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })}\n`
          );
        } else if (parsed.id === 2 && parsed.result && typeof parsed.result === "object") {
          const r = parsed.result as { tools?: Array<{ name?: string }> };
          const tools = Array.isArray(r.tools)
            ? r.tools.map((t) => String(t?.name || "")).filter(Boolean)
            : [];
          finish({
            ok: gotInit && tools.length > 0,
            serverName,
            serverVersion,
            toolCount: tools.length,
            tools,
            ...(gotInit && tools.length > 0 ? {} : { error: "未获取到有效 MCP 工具清单" }),
          });
          return;
        }
      }
    });

    child.on("close", (code) => {
      if (!settled) {
        finish({
          ok: false,
          toolCount: 0,
          tools: [],
          error: `MCP 进程提前退出（code=${code}）`,
        });
      }
    });

    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "year-letter-selftest", version: "1.0.0" },
        },
      })}\n`
    );
  });
}
