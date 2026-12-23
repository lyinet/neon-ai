// 多 AI Provider 配置与统一调用层（支持 Neon AI Gateway / OpenAI / Anthropic / 第三方 OpenAI 兼容中转站）

import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { neon as neonAi } from "@neon/ai-sdk-provider";
import { generateText, streamText } from "ai";
import { DEFAULT_MODEL, FALLBACK_MODEL, IMAGE_MODEL, MAP_MODEL } from "./env.js";

export type ProviderType = "neon" | "openai" | "anthropic" | "custom" | "local-cli";
export type RoleKey = "writer" | "mapper" | "template" | "image";

export interface LocalCliInfo {
  id: string;
  name: string;
  available: boolean;
  hint: string;
}

export interface ImageGenerateResult {
  url: string;
  filePath: string;
  model: string;
  provider: ProviderType;
}

export interface ProviderRoleConfig {
  provider: ProviderType;
  baseUrl?: string;
  apiKey?: string;
  model: string;
}

export interface ProviderRolePatch {
  provider?: ProviderType;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  clearApiKey?: boolean;
}

export interface AppSettings {
  writer: ProviderRoleConfig;
  mapper: ProviderRoleConfig;
  template: ProviderRoleConfig;
  image: ProviderRoleConfig;
  enableIllustrations: boolean;
  defaultTemplateId: string;
  defaultLanguage: "zh" | "en";
  fallbackModel?: string;
}

export interface AppSettingsPatch {
  writer?: ProviderRolePatch;
  mapper?: ProviderRolePatch;
  template?: ProviderRolePatch;
  image?: ProviderRolePatch;
  enableIllustrations?: boolean;
  defaultTemplateId?: string;
  defaultLanguage?: "zh" | "en";
  fallbackModel?: string;
}

export interface MaskedRoleConfig {
  provider: ProviderType;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  maskedApiKey: string;
}

export interface MaskedAppSettings {
  writer: MaskedRoleConfig;
  mapper: MaskedRoleConfig;
  template: MaskedRoleConfig;
  image: MaskedRoleConfig;
  enableIllustrations: boolean;
  defaultTemplateId: string;
  defaultLanguage: "zh" | "en";
  fallbackModel: string;
}

export interface GenerateRoleOptions {
  modelOverride?: string;
  configOverride?: Partial<ProviderRoleConfig> & { clearApiKey?: boolean };
  timeoutMs?: number;
  maxTokens?: number;
  temperature?: number;
}

export interface StreamRoleOptions extends GenerateRoleOptions {
  firstChunkTimeoutMs?: number;
  idleTimeoutMs?: number;
  totalTimeoutMs?: number;
  onText?: (delta: string, accumulated: string) => void;
}

export interface RoleCallResult {
  text: string;
  model: string;
  provider: ProviderType;
}

export interface ConnectionTestResult {
  ok: boolean;
  provider: ProviderType;
  model: string;
  latencyMs: number;
  reply?: string;
  error?: string;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(currentDir, "..");
const SETTINGS_PATH = path.join(PROJECT_ROOT, "data", "settings.json");
const IMAGES_DIR = path.join(PROJECT_ROOT, "reports", "images");

const VALID_PROVIDERS = new Set<ProviderType>([
  "neon",
  "openai",
  "anthropic",
  "custom",
  "local-cli",
]);

// 生成默认配置（从环境变量读取模型默认值）
export function getDefaultSettings(): AppSettings {
  return {
    writer: { provider: "neon", baseUrl: "", apiKey: "", model: DEFAULT_MODEL },
    mapper: { provider: "neon", baseUrl: "", apiKey: "", model: MAP_MODEL },
    template: { provider: "neon", baseUrl: "", apiKey: "", model: MAP_MODEL },
    image: { provider: "neon", baseUrl: "", apiKey: "", model: IMAGE_MODEL },
    enableIllustrations: true,
    defaultTemplateId: "cn-guofeng",
    defaultLanguage: "zh",
    fallbackModel: FALLBACK_MODEL,
  };
}

// 规范化 Provider 类型
function normalizeProvider(val: unknown, fallback: ProviderType = "neon"): ProviderType {
  return typeof val === "string" && VALID_PROVIDERS.has(val as ProviderType)
    ? (val as ProviderType)
    : fallback;
}

// 对 API Key 进行掩码脱敏，绝不暴露明文
export function maskApiKey(apiKey?: string): string {
  const key = (apiKey || "").trim();
  if (!key) return "";
  if (key.length <= 8) return "****";
  const prefixLen = key.startsWith("sk-") ? 3 : Math.min(3, key.length - 5);
  return `${key.slice(0, prefixLen)}****${key.slice(-4)}`;
}

// 判断前端传来的 apiKey 是否为空或掩码占位符
function isMaskedPlaceholder(value?: string): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return trimmed.includes("****") || trimmed.includes("•••") || trimmed.includes("***");
}

// 清洗错误消息中意外出现的明文密钥
function redactSecretFromError(message: string, secret?: string): string {
  if (!secret || secret.length < 6) return message;
  return message.split(secret).join(maskApiKey(secret));
}

// 规范化单个角色配置
function normalizeRoleConfig(
  raw: Partial<ProviderRoleConfig> | undefined,
  fallback: ProviderRoleConfig
): ProviderRoleConfig {
  return {
    provider: normalizeProvider(raw?.provider, fallback.provider),
    baseUrl: typeof raw?.baseUrl === "string" ? raw.baseUrl.trim() : fallback.baseUrl || "",
    apiKey: typeof raw?.apiKey === "string" ? raw.apiKey.trim() : fallback.apiKey || "",
    model:
      typeof raw?.model === "string" && raw.model.trim() ? raw.model.trim() : fallback.model,
  };
}

// 加载完整设置（仅后端内部使用，含真实 API Key）
export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  if (!fs.existsSync(SETTINGS_PATH)) {
    return defaults;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(SETTINGS_PATH, "utf-8")) as Partial<AppSettings>;
    return {
      writer: normalizeRoleConfig(parsed.writer, defaults.writer),
      mapper: normalizeRoleConfig(parsed.mapper, defaults.mapper),
      template: normalizeRoleConfig(parsed.template, defaults.template),
      image: normalizeRoleConfig(parsed.image, defaults.image),
      enableIllustrations:
        typeof parsed.enableIllustrations === "boolean"
          ? parsed.enableIllustrations
          : defaults.enableIllustrations,
      defaultTemplateId:
        typeof parsed.defaultTemplateId === "string" && parsed.defaultTemplateId.trim()
          ? parsed.defaultTemplateId.trim()
          : defaults.defaultTemplateId,
      defaultLanguage: parsed.defaultLanguage === "en" ? "en" : "zh",
      fallbackModel:
        typeof parsed.fallbackModel === "string" && parsed.fallbackModel.trim()
          ? parsed.fallbackModel.trim()
          : defaults.fallbackModel,
    };
  } catch {
    return defaults;
  }
}

// 将角色配置转换为对外安全的掩码视图
function toMaskedRole(role: ProviderRoleConfig): MaskedRoleConfig {
  const hasKey = Boolean(role.apiKey && role.apiKey.trim());
  return {
    provider: role.provider,
    baseUrl: role.baseUrl || "",
    model: role.model,
    hasApiKey: hasKey,
    maskedApiKey: hasKey ? maskApiKey(role.apiKey) : "",
  };
}

// 加载脱敏后的设置（供 API / 前端安全读取）
export function loadMaskedSettings(): MaskedAppSettings {
  const settings = loadSettings();
  return {
    writer: toMaskedRole(settings.writer),
    mapper: toMaskedRole(settings.mapper),
    template: toMaskedRole(settings.template),
    image: toMaskedRole(settings.image),
    enableIllustrations: settings.enableIllustrations,
    defaultTemplateId: settings.defaultTemplateId,
    defaultLanguage: settings.defaultLanguage,
    fallbackModel: settings.fallbackModel || FALLBACK_MODEL,
  };
}

// 合并单个角色的增量更新（支持掩码保留原 Key 与 clearApiKey 清空）
function mergeRolePatch(
  current: ProviderRoleConfig,
  patch?: ProviderRolePatch
): ProviderRoleConfig {
  if (!patch) return current;
  let nextApiKey = current.apiKey || "";
  if (patch.clearApiKey === true) {
    nextApiKey = "";
  } else if (typeof patch.apiKey === "string" && !isMaskedPlaceholder(patch.apiKey)) {
    nextApiKey = patch.apiKey.trim();
  }

  return {
    provider: patch.provider ? normalizeProvider(patch.provider, current.provider) : current.provider,
    baseUrl: typeof patch.baseUrl === "string" ? patch.baseUrl.trim() : current.baseUrl || "",
    apiKey: nextApiKey,
    model:
      typeof patch.model === "string" && patch.model.trim() ? patch.model.trim() : current.model,
  };
}

// 保存设置至 data/settings.json（强制权限 0o600），返回脱敏视图
export function saveSettings(patch: AppSettingsPatch): MaskedAppSettings {
  const current = loadSettings();
  const next: AppSettings = {
    writer: mergeRolePatch(current.writer, patch.writer),
    mapper: mergeRolePatch(current.mapper, patch.mapper),
    template: mergeRolePatch(current.template, patch.template),
    image: mergeRolePatch(current.image, patch.image),
    enableIllustrations:
      typeof patch.enableIllustrations === "boolean"
        ? patch.enableIllustrations
        : current.enableIllustrations,
    defaultTemplateId:
      typeof patch.defaultTemplateId === "string" && patch.defaultTemplateId.trim()
        ? patch.defaultTemplateId.trim()
        : current.defaultTemplateId,
    defaultLanguage:
      patch.defaultLanguage === "en" || patch.defaultLanguage === "zh"
        ? patch.defaultLanguage
        : current.defaultLanguage,
    fallbackModel:
      typeof patch.fallbackModel === "string" && patch.fallbackModel.trim()
        ? patch.fallbackModel.trim()
        : current.fallbackModel || FALLBACK_MODEL,
  };

  fs.mkdirSync(path.dirname(SETTINGS_PATH), { recursive: true });
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(next, null, 2), {
    encoding: "utf-8",
    mode: 0o600,
  });
  try {
    fs.chmodSync(SETTINGS_PATH, 0o600);
  } catch {
    // 忽略不支持 chmod 的文件系统
  }

  return loadMaskedSettings();
}

// 构造 OpenAI 兼容协议接口 URL（自动兼容官方与第三方中转站）
function buildOpenAiChatUrl(provider: ProviderType, rawBaseUrl?: string): string {
  const defaultBase = provider === "openai" ? "https://api.openai.com/v1" : "";
  const base = (rawBaseUrl || defaultBase).trim().replace(/\/+$/, "");
  if (!base) {
    throw new Error("使用自定义中转站（custom）时必须填写 Base URL");
  }
  if (base.endsWith("/chat/completions")) {
    return base;
  }
  try {
    const parsed = new URL(base);
    if (!parsed.pathname || parsed.pathname === "/") {
      return `${base}/v1/chat/completions`;
    }
  } catch {
    throw new Error(`Base URL 格式无效：${base}`);
  }
  return `${base}/chat/completions`;
}

// 构造 Anthropic 协议接口 URL（自动兼容带或不带 /v1）
function buildAnthropicMessagesUrl(rawBaseUrl?: string): string {
  const base = (rawBaseUrl || "https://api.anthropic.com").trim().replace(/\/+$/, "");
  if (base.endsWith("/messages")) {
    return base;
  }
  if (base.endsWith("/v1")) {
    return `${base}/messages`;
  }
  return `${base}/v1/messages`;
}

// 校验 Neon 环境变量
function assertNeonEnv(): void {
  if (!process.env.NEON_AI_GATEWAY_TOKEN || !process.env.NEON_AI_GATEWAY_BASE_URL) {
    throw new Error(
      "缺少 NEON_AI_GATEWAY_TOKEN 或 NEON_AI_GATEWAY_BASE_URL，请配置 .env.local 或在设置中切换其他 AI Provider。"
    );
  }
}

// 解析实际生效的角色配置（合并保存的配置与临时覆盖参数）
function resolveRoleConfig(
  role: RoleKey,
  opts?: GenerateRoleOptions
): ProviderRoleConfig {
  const settings = loadSettings();
  const base = settings[role];
  const merged = mergeRolePatch(base, opts?.configOverride);
  if (opts?.modelOverride && opts.modelOverride.trim()) {
    merged.model = opts.modelOverride.trim();
  }
  return merged;
}

// 读取错误响应体片段
async function readHttpError(res: Response, secret?: string): Promise<string> {
  let body = "";
  try {
    body = (await res.text()).slice(0, 400);
  } catch {
    body = "";
  }
  const msg = `HTTP ${res.status} ${res.statusText}${body ? ` - ${body}` : ""}`;
  return redactSecretFromError(msg, secret);
}

// OpenAI 兼容协议：非流式生成
async function generateOpenAi(
  cfg: ProviderRoleConfig,
  prompt: string,
  opts?: GenerateRoleOptions
): Promise<string> {
  const url = buildOpenAiChatUrl(cfg.provider, cfg.baseUrl);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cfg.apiKey) {
    headers.Authorization = `Bearer ${cfg.apiKey}`;
  } else if (cfg.provider === "openai") {
    throw new Error("使用 OpenAI 官方协议时必须配置 API Key");
  }

  const body: Record<string, unknown> = {
    model: cfg.model,
    messages: [{ role: "user", content: prompt }],
    stream: false,
  };
  if (opts?.maxTokens) body.max_tokens = opts.maxTokens;
  if (opts?.temperature !== undefined) body.temperature = opts.temperature;

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(opts?.timeoutMs ?? 65_000),
  });

  if (!res.ok) {
    throw new Error(`OpenAI 兼容接口调用失败：${await readHttpError(res, cfg.apiKey)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
  };
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => part?.text || "").join("");
  }
  return "";
}

// Anthropic 协议：非流式生成
async function generateAnthropic(
  cfg: ProviderRoleConfig,
  prompt: string,
  opts?: GenerateRoleOptions
): Promise<string> {
  if (!cfg.apiKey) {
    throw new Error("使用 Anthropic 协议时必须配置 API Key");
  }
  const url = buildAnthropicMessagesUrl(cfg.baseUrl);
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": cfg.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: opts?.maxTokens ?? 4096,
      messages: [{ role: "user", content: prompt }],
      ...(opts?.temperature !== undefined ? { temperature: opts.temperature } : {}),
    }),
    signal: AbortSignal.timeout(opts?.timeoutMs ?? 65_000),
  });

  if (!res.ok) {
    throw new Error(`Anthropic 接口调用失败：${await readHttpError(res, cfg.apiKey)}`);
  }

  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  return (data?.content || [])
    .filter((block) => block?.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("");
}

// 安全检查某个可执行文件是否在 PATH 中（严格使用 execFile，杜绝 shell 注入）
function checkBinaryExists(bin: string): Promise<boolean> {
  const probeCmd = process.platform === "win32" ? "where" : "which";
  return new Promise((resolve) => {
    execFile(probeCmd, [bin], { timeout: 3000 }, (err) => {
      resolve(!err);
    });
  });
}

// 探测本机已安装/可零配置复用的官方 AI CLI
export async function detectLocalClis(): Promise<LocalCliInfo[]> {
  const candidates: Array<{ id: string; bin: string; name: string; hint: string }> = [
    { id: "claude", bin: "claude", name: "Claude Code CLI", hint: "复用本机已登录 Claude Code（Model 填 claude）" },
    { id: "gemini", bin: "gemini", name: "Gemini CLI", hint: "复用本机已登录 Gemini CLI（Model 填 gemini）" },
    { id: "codex", bin: "codex", name: "Codex CLI", hint: "复用本机已登录 Codex CLI（Model 填 codex）" },
    { id: "ollama", bin: "ollama", name: "Ollama 本地模型", hint: "本地离线模型（Model 填 ollama:模型名，如 ollama:qwen2.5）" },
  ];
  const results = await Promise.all(
    candidates.map(async (c) => ({
      id: c.id,
      name: c.name,
      available: await checkBinaryExists(c.bin),
      hint: c.hint,
    }))
  );
  return results;
}

// 通过本机已登录官方 CLI 执行文本生成（严格使用 execFile 参数数组）
function generateLocalCli(
  cfg: ProviderRoleConfig,
  prompt: string,
  opts?: GenerateRoleOptions
): Promise<string> {
  const spec = (cfg.model || "claude").trim();
  const timeoutMs = opts?.timeoutMs ?? 120_000;
  let bin = "claude";
  let args: string[] = [];

  if (spec === "claude" || spec.startsWith("claude:")) {
    bin = "claude";
    args = ["-p", prompt];
  } else if (spec === "gemini" || spec.startsWith("gemini:")) {
    bin = "gemini";
    args = ["-p", prompt];
  } else if (spec === "codex" || spec.startsWith("codex:")) {
    bin = "codex";
    args = ["exec", prompt];
  } else if (spec.startsWith("ollama:")) {
    bin = "ollama";
    const mName = spec.slice("ollama:".length).trim() || "qwen2.5";
    args = ["run", mName, prompt];
  } else {
    throw new Error(
      `不支持的本机 CLI 标识：${spec}。请填写 claude、gemini、codex 或 ollama:模型名`
    );
  }

  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          const detail = (stderr || err.message || "").trim().slice(0, 320);
          reject(new Error(`本机 CLI (${bin}) 调用失败：${detail}`));
          return;
        }
        resolve((stdout || "").trim());
      }
    );
  });
}

// 按指定角色执行非流式文本生成
export async function generateWithRole(
  role: RoleKey,
  prompt: string,
  opts?: GenerateRoleOptions
): Promise<RoleCallResult> {
  const cfg = resolveRoleConfig(role, opts);
  try {
    let text = "";
    if (cfg.provider === "neon") {
      assertNeonEnv();
      const res = await generateText({
        model: neonAi(cfg.model),
        prompt,
        abortSignal: AbortSignal.timeout(opts?.timeoutMs ?? 65_000),
        maxRetries: 1,
      });
      text = res.text;
    } else if (cfg.provider === "local-cli") {
      text = await generateLocalCli(cfg, prompt, opts);
    } else if (cfg.provider === "anthropic") {
      text = await generateAnthropic(cfg, prompt, opts);
    } else {
      text = await generateOpenAi(cfg, prompt, opts);
    }
    return { text, model: cfg.model, provider: cfg.provider };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    throw new Error(redactSecretFromError(raw, cfg.apiKey));
  }
}

// 流式看门狗（统一管理首包超时、流间卡顿超时与总超时）
function createStreamWatchdog(
  controller: AbortController,
  label: string,
  firstChunkTimeoutMs: number,
  idleTimeoutMs: number,
  totalTimeoutMs: number
) {
  let abortReason = "";
  let gotFirst = false;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;

  const firstTimer = setTimeout(() => {
    if (!gotFirst) {
      abortReason = `${label} 首 token 响应超时（>${Math.round(firstChunkTimeoutMs / 1000)}s）`;
      controller.abort(new Error(abortReason));
    }
  }, firstChunkTimeoutMs);

  const totalTimer = setTimeout(() => {
    abortReason = `${label} 总生成耗时超时（>${Math.round(totalTimeoutMs / 1000)}s）`;
    controller.abort(new Error(abortReason));
  }, totalTimeoutMs);

  const bump = () => {
    if (!gotFirst) {
      gotFirst = true;
      clearTimeout(firstTimer);
    }
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      abortReason = `${label} 流式输出中断超时（>${Math.round(idleTimeoutMs / 1000)}s 无新内容）`;
      controller.abort(new Error(abortReason));
    }, idleTimeoutMs);
  };

  const cleanup = () => {
    clearTimeout(firstTimer);
    clearTimeout(totalTimer);
    if (idleTimer) clearTimeout(idleTimer);
  };

  return { bump, cleanup, getAbortReason: () => abortReason };
}

// 通用 SSE 流读取器（逐行解析 data: payload）
async function consumeSseStream(
  res: Response,
  extractDelta: (jsonPayload: Record<string, unknown>) => string,
  onDelta: (delta: string) => void
): Promise<void> {
  if (!res.body) {
    throw new Error("远端未返回可读的流式响应体");
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || !line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const parsed = JSON.parse(payload) as Record<string, unknown>;
        const delta = extractDelta(parsed);
        if (delta) onDelta(delta);
      } catch {
        // 忽略非 JSON 心跳或注释行
      }
    }
  }
}

// 按指定角色执行流式文本生成（带首 token 超时与流卡顿保护）
export async function streamWithRole(
  role: RoleKey,
  prompt: string,
  opts?: StreamRoleOptions
): Promise<RoleCallResult> {
  const cfg = resolveRoleConfig(role, opts);
  const firstChunkTimeoutMs = opts?.firstChunkTimeoutMs ?? 75_000;
  const idleTimeoutMs = opts?.idleTimeoutMs ?? 60_000;
  const totalTimeoutMs = opts?.totalTimeoutMs ?? 300_000;

  const controller = new AbortController();
  const watchdog = createStreamWatchdog(
    controller,
    `模型 ${cfg.model}`,
    firstChunkTimeoutMs,
    idleTimeoutMs,
    totalTimeoutMs
  );

  let accumulated = "";
  const handleDelta = (delta: string) => {
    if (!delta) return;
    watchdog.bump();
    accumulated += delta;
    opts?.onText?.(delta, accumulated);
  };

  try {
    if (cfg.provider === "neon") {
      assertNeonEnv();
      const result = streamText({
        model: neonAi(cfg.model),
        prompt,
        abortSignal: controller.signal,
        maxRetries: 0,
      });
      for await (const delta of result.textStream) {
        handleDelta(delta);
      }
    } else if (cfg.provider === "local-cli") {
      const text = await generateLocalCli(cfg, prompt, { timeoutMs: totalTimeoutMs });
      if (text) handleDelta(text);
    } else if (cfg.provider === "anthropic") {
      if (!cfg.apiKey) {
        throw new Error("使用 Anthropic 协议时必须配置 API Key");
      }
      const url = buildAnthropicMessagesUrl(cfg.baseUrl);
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": cfg.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: opts?.maxTokens ?? 8192,
          messages: [{ role: "user", content: prompt }],
          stream: true,
          ...(opts?.temperature !== undefined ? { temperature: opts.temperature } : {}),
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Anthropic 流式调用失败：${await readHttpError(res, cfg.apiKey)}`);
      }
      await consumeSseStream(
        res,
        (payload) => {
          if (payload.type === "content_block_delta") {
            const delta = payload.delta as { type?: string; text?: string } | undefined;
            if (delta?.type === "text_delta" && typeof delta.text === "string") {
              return delta.text;
            }
          }
          return "";
        },
        handleDelta
      );
    } else {
      const url = buildOpenAiChatUrl(cfg.provider, cfg.baseUrl);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (cfg.apiKey) {
        headers.Authorization = `Bearer ${cfg.apiKey}`;
      } else if (cfg.provider === "openai") {
        throw new Error("使用 OpenAI 官方协议时必须配置 API Key");
      }
      const body: Record<string, unknown> = {
        model: cfg.model,
        messages: [{ role: "user", content: prompt }],
        stream: true,
      };
      if (opts?.maxTokens) body.max_tokens = opts.maxTokens;
      if (opts?.temperature !== undefined) body.temperature = opts.temperature;

      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`OpenAI 兼容流式调用失败：${await readHttpError(res, cfg.apiKey)}`);
      }
      await consumeSseStream(
        res,
        (payload) => {
          const choices = payload.choices as
            | Array<{ delta?: { content?: string }; text?: string }>
            | undefined;
          const first = choices?.[0];
          if (typeof first?.delta?.content === "string") return first.delta.content;
          if (typeof first?.text === "string") return first.text;
          return "";
        },
        handleDelta
      );
    }

    const abortReason = watchdog.getAbortReason();
    if (abortReason) {
      throw new Error(abortReason);
    }
    return { text: accumulated, model: cfg.model, provider: cfg.provider };
  } catch (err) {
    const abortReason = watchdog.getAbortReason();
    const raw = abortReason || (err instanceof Error ? err.message : String(err));
    throw new Error(redactSecretFromError(raw, cfg.apiKey));
  } finally {
    watchdog.cleanup();
  }
}

// 根据 mimeType 推导安全图片扩展名
function extFromMime(mime?: string): string {
  const m = (mime || "").toLowerCase();
  if (m.includes("png")) return "png";
  if (m.includes("webp")) return "webp";
  return "jpg";
}

// 构造 OpenAI 兼容生图 URL
function buildOpenAiImageUrl(provider: ProviderType, rawBaseUrl?: string): string {
  const defaultBase = provider === "openai" ? "https://api.openai.com/v1" : "";
  const base = (rawBaseUrl || defaultBase).trim().replace(/\/+$/, "");
  if (!base) {
    throw new Error("使用自定义中转站生图时必须填写 Base URL");
  }
  if (base.endsWith("/images/generations")) return base;
  try {
    const parsed = new URL(base);
    if (!parsed.pathname || parsed.pathname === "/") {
      return `${base}/v1/images/generations`;
    }
  } catch {
    throw new Error(`Base URL 格式无效：${base}`);
  }
  return `${base}/images/generations`;
}

// 将图片 Buffer 安全写入 reports/images/
function persistImageBuffer(buf: Buffer, ext: string, prefix = "illust"): { url: string; filePath: string } {
  fs.mkdirSync(IMAGES_DIR, { recursive: true });
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "illust";
  const rand = crypto.randomBytes(4).toString("hex");
  const filename = `${safePrefix}-${Date.now()}-${rand}.${ext}`;
  const filePath = path.join(IMAGES_DIR, filename);
  fs.writeFileSync(filePath, buf);
  return { url: `/reports/images/${filename}`, filePath };
}

// 经 Neon Gemini 原生端点生图
async function generateImageViaNeonGemini(model: string, prompt: string): Promise<{ buf: Buffer; ext: string }> {
  const base = (process.env.NEON_AI_GATEWAY_BASE_URL || "").trim().replace(/\/+$/, "");
  const token = (process.env.NEON_AI_GATEWAY_TOKEN || "").trim();
  const endpoint = `${base}/gemini/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
    }),
    signal: AbortSignal.timeout(90_000),
  });

  if (!res.ok) {
    throw new Error(`Neon Gemini 生图接口失败：${await readHttpError(res, token)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ inlineData?: { data?: string; mimeType?: string }; inline_data?: { data?: string; mime_type?: string } }>;
      };
    }>;
  };
  const parts = data?.candidates?.[0]?.content?.parts || [];
  for (const p of parts) {
    const inline = p.inlineData || p.inline_data;
    const b64 = inline?.data;
    const mime = (inline as { mimeType?: string; mime_type?: string } | undefined)?.mimeType
      || (inline as { mimeType?: string; mime_type?: string } | undefined)?.mime_type;
    if (b64 && b64.length > 100) {
      return { buf: Buffer.from(b64, "base64"), ext: extFromMime(mime) };
    }
  }
  throw new Error(`Neon Gemini 模型 ${model} 未返回图片数据`);
}

// 经 Neon OpenAI Responses 内置 image_generation 工具流式生图（严格流式防 655KB 限制）
async function generateImageViaNeonResponses(model: string, prompt: string): Promise<{ buf: Buffer; ext: string }> {
  const result = streamText({
    model: neonAi(model),
    prompt: `Generate an image directly using the image_generation tool. Do not ask follow-up questions. Image prompt: ${prompt}`,
    tools: {
      image_generation: neonAi.tools.imageGeneration({
        outputFormat: "jpeg",
        size: "1024x1024",
      }),
    },
    abortSignal: AbortSignal.timeout(120_000),
  });

  for await (const part of result.fullStream) {
    if (part.type === "tool-result" && !part.dynamic) {
      const output = part.output as { result?: unknown } | undefined;
      if (output && typeof output.result === "string" && output.result.length > 100) {
        return { buf: Buffer.from(output.result, "base64"), ext: "jpg" };
      }
    }
  }
  throw new Error(`Neon Responses 模型 ${model} 流式生图未返回图片数据`);
}

// 按「插画生图 AI」角色配置生成插图并保存至 reports/images/
export async function generateImageWithRole(
  prompt: string,
  opts?: {
    filenamePrefix?: string;
    styleHint?: string;
    overrideModel?: string;
    configOverride?: Partial<ProviderRoleConfig> & { clearApiKey?: boolean };
  }
): Promise<ImageGenerateResult> {
  const cfg = resolveRoleConfig("image", {
    modelOverride: opts?.overrideModel,
    configOverride: opts?.configOverride,
  });
  const fullPrompt = opts?.styleHint ? `${opts.styleHint}. ${prompt}` : prompt;

  try {
    if (cfg.provider === "neon") {
      assertNeonEnv();
      let generated: { buf: Buffer; ext: string };
      let usedModel = cfg.model || IMAGE_MODEL;

      if (usedModel.startsWith("gemini-")) {
        try {
          generated = await generateImageViaNeonGemini(usedModel, fullPrompt);
        } catch (geminiErr) {
          // 若 Gemini 原生生图端点暂不可用，自动回退至 OpenAI Responses image_generation 流式工具
          const fallbackModel = "gpt-5-4-mini";
          try {
            generated = await generateImageViaNeonResponses(fallbackModel, fullPrompt);
            usedModel = `${fallbackModel} (image_generation)`;
          } catch {
            throw geminiErr;
          }
        }
      } else {
        generated = await generateImageViaNeonResponses(usedModel, fullPrompt);
      }

      const saved = persistImageBuffer(generated.buf, generated.ext, opts?.filenamePrefix || "letter");
      return { url: saved.url, filePath: saved.filePath, model: usedModel, provider: "neon" };
    }

    if (cfg.provider === "anthropic" || cfg.provider === "local-cli") {
      throw new Error("当前选中的协议不支持直接生图，请将「插画生图 AI」切换为 Neon AI Gateway、OpenAI 或兼容中转站");
    }

    // OpenAI 官方或第三方 OpenAI 兼容生图接口
    const url = buildOpenAiImageUrl(cfg.provider, cfg.baseUrl);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    else if (cfg.provider === "openai") {
      throw new Error("使用 OpenAI 官方生图时必须配置 API Key");
    }

    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: cfg.model,
        prompt: fullPrompt,
        size: "1024x1024",
        response_format: "b64_json",
      }),
      signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) {
      throw new Error(`生图接口调用失败：${await readHttpError(res, cfg.apiKey)}`);
    }
    const data = (await res.json()) as {
      data?: Array<{ b64_json?: string; url?: string }>;
    };
    const item = data?.data?.[0];
    if (item?.b64_json) {
      const saved = persistImageBuffer(Buffer.from(item.b64_json, "base64"), "png", opts?.filenamePrefix || "letter");
      return { url: saved.url, filePath: saved.filePath, model: cfg.model, provider: cfg.provider };
    }
    if (item?.url) {
      const dl = await fetch(item.url, { signal: AbortSignal.timeout(30_000) });
      if (!dl.ok) throw new Error(`下载生图结果失败：HTTP ${dl.status}`);
      const buf = Buffer.from(await dl.arrayBuffer());
      const ext = extFromMime(dl.headers.get("content-type") || undefined);
      const saved = persistImageBuffer(buf, ext, opts?.filenamePrefix || "letter");
      return { url: saved.url, filePath: saved.filePath, model: cfg.model, provider: cfg.provider };
    }
    throw new Error("生图接口未返回 b64_json 或 url");
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    throw new Error(redactSecretFromError(raw, cfg.apiKey));
  }
}

// 实测指定角色的连通性与响应延迟
export async function testRoleConnection(
  role: RoleKey,
  override?: Partial<ProviderRoleConfig> & { clearApiKey?: boolean }
): Promise<ConnectionTestResult> {
  const cfg = resolveRoleConfig(role, { configOverride: override });
  const startedAt = Date.now();
  try {
    if (role === "image") {
      const imgRes = await generateImageWithRole(
        "A minimal warm ink dot on plain cream paper, tiny delicate editorial sketch, no text",
        { filenamePrefix: "test-probe", configOverride: override }
      );
      try {
        if (fs.existsSync(imgRes.filePath)) fs.unlinkSync(imgRes.filePath);
      } catch {
        // 忽略清理测试图片失败
      }
      return {
        ok: true,
        provider: imgRes.provider,
        model: imgRes.model,
        latencyMs: Date.now() - startedAt,
        reply: "生图测试成功（图片已校验并自动清理）",
      };
    }

    const res = await generateWithRole(role, "请只回复两个字母：OK", {
      configOverride: override,
      timeoutMs: 25_000,
      maxTokens: 32,
    });
    return {
      ok: true,
      provider: res.provider,
      model: res.model,
      latencyMs: Date.now() - startedAt,
      reply: res.text.trim().slice(0, 120),
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      provider: cfg.provider,
      model: cfg.model,
      latencyMs: Date.now() - startedAt,
      error: redactSecretFromError(raw, cfg.apiKey),
    };
  }
}
