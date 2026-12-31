// 首 token 超时、流式看门狗与 SSE 增量解析（独立模块：仅依赖全局对象，便于 Node 直接运行源码测试）

export const FIRST_TOKEN_BASE_MS = 75_000;
export const FIRST_TOKEN_PER_1K_CHARS_MS = 2_000;
export const FIRST_TOKEN_CAP_SEC_DEFAULT = 300;
export const FIRST_TOKEN_CAP_SEC_MIN = 30;
export const FIRST_TOKEN_CAP_SEC_MAX = 600;
export const IDLE_TIMEOUT_MS = 60_000;
export const TOTAL_TIMEOUT_MIN_MS = 300_000;
export const TOTAL_TIMEOUT_AFTER_FIRST_MS = 300_000;

// 规范化设置中的「首 token 超时上限（秒）」：非法值回落默认，范围 30~600 秒
export function normalizeFirstTokenTimeoutSec(
  value: unknown,
  fallback: number = FIRST_TOKEN_CAP_SEC_DEFAULT
): number {
  const fallbackRaw = typeof fallback === "number" && Number.isFinite(fallback) ? fallback : FIRST_TOKEN_CAP_SEC_DEFAULT;
  const fallbackSec = Math.round(Math.min(FIRST_TOKEN_CAP_SEC_MAX, Math.max(FIRST_TOKEN_CAP_SEC_MIN, fallbackRaw)));
  let n = NaN;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && value.trim()) n = Number(value);
  if (!Number.isFinite(n)) return fallbackSec;
  return Math.round(Math.min(FIRST_TOKEN_CAP_SEC_MAX, Math.max(FIRST_TOKEN_CAP_SEC_MIN, n)));
}

// 首 token 超时按提示词规模放宽（基础 75 秒 + 每 1000 字 2 秒），并以设置的上限封顶
export function computeFirstTokenTimeoutMs(
  promptChars: number,
  capSec: number = FIRST_TOKEN_CAP_SEC_DEFAULT
): number {
  const chars = Number.isFinite(promptChars) && promptChars > 0 ? Math.floor(promptChars) : 0;
  const capMs = normalizeFirstTokenTimeoutSec(capSec) * 1000;
  const scaled = FIRST_TOKEN_BASE_MS + Math.ceil(chars / 1000) * FIRST_TOKEN_PER_1K_CHARS_MS;
  return Math.min(scaled, capMs);
}

export interface LetterStreamTimeouts {
  firstChunkTimeoutMs: number;
  idleTimeoutMs: number;
  totalTimeoutMs: number;
}

// 年度长信流式调用的一组超时：首 token 随提示词放宽，总超时给首 token 之后留足写作时间
export function computeLetterStreamTimeouts(promptChars: number, capSec?: number): LetterStreamTimeouts {
  const firstChunkTimeoutMs = computeFirstTokenTimeoutMs(promptChars, capSec);
  return {
    firstChunkTimeoutMs,
    idleTimeoutMs: IDLE_TIMEOUT_MS,
    totalTimeoutMs: Math.max(TOTAL_TIMEOUT_MIN_MS, firstChunkTimeoutMs + TOTAL_TIMEOUT_AFTER_FIRST_MS),
  };
}

export type StreamTimeoutKind = "first" | "idle" | "total";

// 超时错误带上原因解释与可操作建议（换非推理模型 / 调大超时 / 缩短语料）
export function formatStreamTimeoutMessage(kind: StreamTimeoutKind, label: string, timeoutMs: number): string {
  const sec = Math.max(1, Math.round(timeoutMs / 1000));
  if (kind === "first") {
    return `${label} 首 token 响应超时（等待超过 ${sec} 秒仍无任何内容返回）。当前模型可能是推理模型（思考时间较长），或提示词过大/中转站繁忙。建议：换用非推理模型，或在设置中调大「首 token 超时上限」，或缩短年度语料/记忆档案后重试`;
  }
  if (kind === "idle") {
    return `${label} 流式输出中断超时（超过 ${sec} 秒没有收到新内容）。建议：换用更稳定的非推理模型，或在设置中调大「首 token 超时上限」，或缩短年度语料/记忆档案后重试`;
  }
  return `${label} 总生成耗时超时（超过 ${sec} 秒）。建议：换用更快的非推理模型，或在设置中调大「首 token 超时上限」，或缩短年度语料/记忆档案后重试`;
}

export interface StreamWatchdog {
  bump: () => void;
  cleanup: () => void;
  getAbortReason: () => string;
}

// 流式看门狗（统一管理首包超时、流间卡顿超时与总超时；任何有效增量都应调用 bump）
export function createStreamWatchdog(
  controller: AbortController,
  label: string,
  firstChunkTimeoutMs: number,
  idleTimeoutMs: number,
  totalTimeoutMs: number
): StreamWatchdog {
  let abortReason = "";
  let gotFirst = false;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;

  const abortWith = (kind: StreamTimeoutKind, timeoutMs: number) => {
    if (abortReason) return;
    abortReason = formatStreamTimeoutMessage(kind, label, timeoutMs);
    controller.abort(new Error(abortReason));
  };

  const firstTimer = setTimeout(() => {
    if (!gotFirst) abortWith("first", firstChunkTimeoutMs);
  }, firstChunkTimeoutMs);

  const totalTimer = setTimeout(() => abortWith("total", totalTimeoutMs), totalTimeoutMs);

  const bump = () => {
    if (!gotFirst) {
      gotFirst = true;
      clearTimeout(firstTimer);
    }
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => abortWith("idle", idleTimeoutMs), idleTimeoutMs);
  };

  const cleanup = () => {
    clearTimeout(firstTimer);
    clearTimeout(totalTimer);
    if (idleTimer) clearTimeout(idleTimer);
  };

  return { bump, cleanup, getAbortReason: () => abortReason };
}

export interface SseDelta {
  content?: string;
  reasoning?: string;
}

// OpenAI 兼容流式增量：reasoning_content / reasoning 是推理过程，content 才是正文
export function extractOpenAiChatDelta(payload: Record<string, unknown>): SseDelta {
  const choices = payload.choices as
    | Array<{
        delta?: { content?: unknown; reasoning_content?: unknown; reasoning?: unknown };
        text?: unknown;
      }>
    | undefined;
  const first = choices?.[0];
  const delta = first?.delta;
  const content =
    typeof delta?.content === "string"
      ? delta.content
      : typeof first?.text === "string"
        ? first.text
        : "";
  const reasoning =
    typeof delta?.reasoning_content === "string"
      ? delta.reasoning_content
      : typeof delta?.reasoning === "string"
        ? delta.reasoning
        : "";
  return { content, reasoning };
}

// Anthropic 流式增量：thinking_delta 是推理过程，text_delta 才是正文
export function extractAnthropicDelta(payload: Record<string, unknown>): SseDelta {
  if (payload.type === "content_block_delta") {
    const delta = payload.delta as { type?: string; text?: string; thinking?: string } | undefined;
    if (delta?.type === "text_delta" && typeof delta.text === "string") return { content: delta.text };
    if (delta?.type === "thinking_delta" && typeof delta.thinking === "string") {
      return { reasoning: delta.thinking };
    }
  }
  return {};
}

// 通用 SSE 流读取器（逐行解析 data: payload，同时回调正文与推理内容）
export async function consumeSseStream(
  res: Response,
  extractDelta: (jsonPayload: Record<string, unknown>) => SseDelta | string,
  onDelta: (delta: string) => void,
  onReasoning?: (delta: string) => void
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
        const extracted = extractDelta(parsed);
        if (typeof extracted === "string") {
          if (extracted) onDelta(extracted);
          continue;
        }
        if (extracted.reasoning) onReasoning?.(extracted.reasoning);
        if (extracted.content) onDelta(extracted.content);
      } catch {
        // 忽略非 JSON 心跳或注释行
      }
    }
  }
}
