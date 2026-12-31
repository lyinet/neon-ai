// OpenAI 兼容中转站的模型列表获取与错误分类（独立模块：仅依赖全局 fetch，便于 Node 直接运行源码测试）

export type RelayErrorCode =
  | "missing_url"
  | "invalid_url"
  | "cors"
  | "connection_refused"
  | "dns"
  | "timeout"
  | "tls"
  | "network"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "http_error"
  | "invalid_json"
  | "invalid_list";

export class RelayModelsError extends Error {
  code: RelayErrorCode;
  status?: number;
  constructor(code: RelayErrorCode, message: string, status?: number) {
    super(message);
    this.name = "RelayModelsError";
    this.code = code;
    this.status = status;
  }
}

// 对 API Key 进行掩码脱敏，绝不暴露明文
function maskApiKey(apiKey?: string): string {
  const key = (apiKey || "").trim();
  if (!key) return "";
  if (key.length <= 8) return "****";
  const prefixLen = key.startsWith("sk-") ? 3 : Math.min(3, key.length - 5);
  return `${key.slice(0, prefixLen)}****${key.slice(-4)}`;
}

// 清洗错误消息中意外出现的明文密钥
function redactSecretFromError(message: string, secret?: string): string {
  if (!secret || secret.length < 6) return message;
  return message.split(secret).join(maskApiKey(secret));
}

// 构造 OpenAI 兼容模型列表 URL：{中转站地址}/v1/models（已带版本段或 /models 时自动归一化）
export function buildOpenAiModelsUrl(rawBaseUrl?: string): string {
  const base = (rawBaseUrl || "").trim().replace(/\/+$/, "");
  if (!base) {
    throw new RelayModelsError("missing_url", "请填写中转站地址（Base URL）");
  }
  if (base.endsWith("/models")) return base;
  if (base.endsWith("/chat/completions")) {
    return `${base.slice(0, -"/chat/completions".length)}/models`;
  }
  let parsed: URL;
  try {
    parsed = new URL(base);
  } catch {
    throw new RelayModelsError(
      "invalid_url",
      `中转站地址格式不正确：${base}。请填写以 http:// 或 https:// 开头的完整地址，例如 https://relay.example.com/v1`
    );
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new RelayModelsError("invalid_url", "中转站地址必须以 http:// 或 https:// 开头");
  }
  if (parsed.username || parsed.password) {
    throw new RelayModelsError("invalid_url", "中转站地址不能包含用户名或密码");
  }
  if (parsed.search || parsed.hash) {
    throw new RelayModelsError("invalid_url", "中转站地址不能包含查询参数（?）或片段（#）");
  }
  const pathname = parsed.pathname.replace(/\/+$/, "");
  if (!pathname) return `${parsed.origin}/v1/models`;
  if (/\/v\d+(?:\.\d+)?$/i.test(pathname)) return `${base}/models`;
  return `${base}/v1/models`;
}

// 解析 OpenAI 兼容 /v1/models 响应（支持 data/models 数组、纯数组与字符串形式的模型 ID）
export function parseModelList(payload: unknown): string[] {
  let source: unknown[] | null = null;
  if (Array.isArray(payload)) {
    source = payload;
  } else if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (Array.isArray(record.data)) source = record.data;
    else if (Array.isArray(record.models)) source = record.models;
  }
  if (!source) {
    throw new RelayModelsError("invalid_list", "中转站返回的内容不是模型列表（缺少 data 或 models 数组）");
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of source) {
    let raw = "";
    if (typeof item === "string") raw = item;
    else if (item && typeof item === "object") {
      const record = item as Record<string, unknown>;
      if (typeof record.id === "string") raw = record.id;
      else if (typeof record.model === "string") raw = record.model;
    }
    const id = raw.trim();
    if (!id || id.length > 200 || /[\u0000-\u001f\u007f]/.test(id) || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

// 将 HTTP 状态码映射为可读中文错误（401/403/404 给出针对性提示）
export function mapRelayHttpStatus(status: number, statusText?: string, detail?: string): RelayModelsError {
  if (status === 401) {
    return new RelayModelsError("unauthorized", "认证失败（HTTP 401）：Key 不正确、已过期或没有填写，请检查中转站 Key", status);
  }
  if (status === 403) {
    return new RelayModelsError("forbidden", "无权访问（HTTP 403）：当前 Key 没有访问权限，或中转站禁止访问模型列表", status);
  }
  if (status === 404) {
    return new RelayModelsError("not_found", "地址路径不正确（HTTP 404）：请检查中转站地址是否少了 /v1，或该服务不支持 /v1/models", status);
  }
  const safeDetail = (detail || "").trim().slice(0, 200);
  return new RelayModelsError(
    "http_error",
    `中转站返回错误（HTTP ${status}${statusText ? " " + statusText : ""}）${safeDetail ? "：" + safeDetail : ""}`,
    status
  );
}

function collectErrorTokens(err: unknown, depth = 0, out: string[] = []): string[] {
  if (!err || depth > 4) return out;
  if (typeof err === "string") {
    out.push(err);
    return out;
  }
  if (typeof err !== "object") return out;
  const record = err as { code?: unknown; name?: unknown; message?: unknown; cause?: unknown; errors?: unknown };
  for (const value of [record.code, record.name, record.message]) {
    if (typeof value === "string") out.push(value);
  }
  if (Array.isArray(record.errors)) {
    for (const inner of record.errors) collectErrorTokens(inner, depth + 1, out);
  }
  if (record.cause) collectErrorTokens(record.cause, depth + 1, out);
  return out;
}

// 将 fetch/网络异常映射为可读中文错误（区分端口未监听、域名解析、超时、TLS、跨源与普通网络错误）
export function describeRelayFetchError(err: unknown, host?: string, secret?: string): RelayModelsError {
  const tokens = collectErrorTokens(err);
  const joined = tokens.join(" ");
  const target = host ? `（${host}）` : "";
  const has = (re: RegExp) => re.test(joined);
  if (has(/timeout|timed?\s?out|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT|AbortError/i)) {
    return new RelayModelsError("timeout", `连接中转站超时${target}：请检查地址是否可达或网络是否畅通`);
  }
  if (has(/ECONNREFUSED|connection refused/i)) {
    return new RelayModelsError("connection_refused", `无法连接中转站${target}：端口没有服务在监听，或地址/端口写错`);
  }
  if (has(/ENOTFOUND|EAI_AGAIN|getaddrinfo|ERR_NAME_NOT_RESOLVED/i)) {
    return new RelayModelsError("dns", `无法连接中转站${target}：域名无法解析，请检查地址拼写`);
  }
  if (has(/CERT|TLS|SSL|self[- ]signed|certificate/i)) {
    return new RelayModelsError("tls", `无法安全连接中转站${target}：HTTPS 证书校验失败，请检查证书或改用正确的 http/https 地址`);
  }
  if (has(/ECONNRESET|EPIPE|socket hang up|UND_ERR_SOCKET/i)) {
    return new RelayModelsError("network", `无法连接中转站${target}：连接被对方中断，请检查中转站是否正常运行`);
  }
  if (has(/\bCORS\b|cross-origin|access-control/i)) {
    return new RelayModelsError("cors", "请求被跨源策略（CORS）拦截：浏览器不能直接访问该中转站地址；通过本机后端转发即可避免");
  }
  const raw = redactSecretFromError(tokens.filter(Boolean).slice(-1)[0] || "未知错误", secret);
  return new RelayModelsError("network", `无法连接中转站${target}：${raw}`);
}

export interface OpenAiModelListResult {
  models: string[];
  endpoint: string;
}

// 按 OpenAI 兼容协议（GET {中转站地址}/v1/models，Authorization: Bearer {Key}）取回模型列表。
// 由本机后端发起，不受浏览器跨源限制；不打印或回传明文 Key，错误消息中的 Key 片段会被脱敏。
export async function listOpenAiModels(
  rawBaseUrl: string,
  apiKey?: string,
  opts?: { timeoutMs?: number; fetchImpl?: typeof fetch }
): Promise<OpenAiModelListResult> {
  const endpoint = buildOpenAiModelsUrl(rawBaseUrl);
  const secret = (apiKey || "").trim();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (secret) headers.Authorization = `Bearer ${secret}`;
  const doFetch = opts?.fetchImpl || fetch;
  let res: Response;
  try {
    res = await doFetch(endpoint, {
      method: "GET",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(opts?.timeoutMs ?? 20_000),
    });
  } catch (err) {
    const host = new URL(endpoint).host;
    throw describeRelayFetchError(err, host, secret);
  }
  if (!res.ok) {
    let body = "";
    try {
      body = (await res.text()).slice(0, 300);
    } catch {
      body = "";
    }
    const detail = redactSecretFromError(body.replace(/\s+/g, " ").trim(), secret);
    throw mapRelayHttpStatus(res.status, res.statusText, detail);
  }
  let payload: unknown;
  try {
    payload = await res.json();
  } catch {
    throw new RelayModelsError("invalid_json", "中转站返回的内容不是有效 JSON，可能不是 OpenAI 兼容接口");
  }
  return { models: parseModelList(payload), endpoint };
}
