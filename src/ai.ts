import { neon as neonAi } from "@neon/ai-sdk-provider";
import { generateText } from "ai";
import { DEFAULT_MODEL } from "./env.js";
import { ensureChatLogsTable } from "./db.js";

export interface AskAiResult {
  model: string;
  text: string;
  loggedToDb: boolean;
}

// 通过 Neon AI Gateway 调用指定模型
export async function askAi(prompt: string, model = DEFAULT_MODEL): Promise<AskAiResult> {
  if (!process.env.NEON_AI_GATEWAY_TOKEN || !process.env.NEON_AI_GATEWAY_BASE_URL) {
    throw new Error(
      "缺少 NEON_AI_GATEWAY_TOKEN 或 NEON_AI_GATEWAY_BASE_URL，请先执行 neon deploy 或 neon env pull。"
    );
  }

  const { text } = await generateText({
    model: neonAi(model),
    prompt,
  });

  // 如果已连接 Postgres，则顺便记录调用日志
  let loggedToDb = false;
  const sql = await ensureChatLogsTable();
  if (sql) {
    await sql`
      INSERT INTO chat_logs (model, prompt, response)
      VALUES (${model}, ${prompt}, ${text})
    `;
    loggedToDb = true;
  }

  return { model, text, loggedToDb };
}
