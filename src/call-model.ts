import { askAi } from "./ai.js";
import { DEFAULT_MODEL } from "./env.js";

const prompt = process.argv.slice(2).join(" ") || "你好！请用一句简短的中文介绍一下你自己。";
const model = DEFAULT_MODEL;

console.log(`正在通过 Neon AI Gateway 调用模型: ${model}`);
console.log(`提示词: ${prompt}`);

try {
  const result = await askAi(prompt, model);
  console.log("\n=== 模型回复 ===");
  console.log(result.text);
  console.log(`\n已写入 Postgres 日志: ${result.loggedToDb ? "是" : "否"}`);
} catch (err) {
  console.error("调用失败:", err instanceof Error ? err.message : err);
  process.exit(1);
}
