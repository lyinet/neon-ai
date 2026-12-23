import dotenv from "dotenv";

// 优先加载 .env.local，其次加载 .env（与 neon deploy 默认输出一致）
dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

// 最终撰写年度长信与默认聊天的模型
export const DEFAULT_MODEL = process.env.NEON_AI_MODEL || "gemini-4-neon";

// Map 阶段并发提炼记忆卡使用的快速模型
export const MAP_MODEL = process.env.NEON_AI_MAP_MODEL || "gemini-3-5-flash";

// 主写信模型遇超时或限流时的自动回退模型
export const FALLBACK_MODEL = process.env.NEON_AI_FALLBACK_MODEL || "gemini-3-5-flash";

// 插画生图默认模型（Neon AI Gateway 支持 Gemini 生图端点及 OpenAI Responses 生图工具）
export const IMAGE_MODEL = process.env.NEON_AI_IMAGE_MODEL || "gemini-3-1-flash-image";

// 返回当前环境变量与模型配置状态（不含任何密钥明文）
export function getEnvStatus() {
  return {
    hasDatabaseUrl: Boolean(process.env.DATABASE_URL),
    hasAiGatewayToken: Boolean(process.env.NEON_AI_GATEWAY_TOKEN),
    hasAiGatewayBaseUrl: Boolean(process.env.NEON_AI_GATEWAY_BASE_URL),
    defaultModel: DEFAULT_MODEL,
    mapModel: MAP_MODEL,
    fallbackModel: FALLBACK_MODEL,
    imageModel: IMAGE_MODEL,
  };
}
