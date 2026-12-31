# Year in AI · 年度回顾 · 年度回顧

## English

Open **Year in AI** in the app. The local server looks for `data/stats.json` first, then `stats.json` at the project root. If you open `recap-demo.html` directly, use **Choose stats.json**. Missing or unreadable summaries show a labelled fictional demo. An empty year is valid.

If neither manual export exists, opening the recap generates a private `data/stats.json` from `data/full-corpus.json` and refreshes it when inputs change. For complete counts, run `python3 scripts/recap_activity.py --year <year>` (or `npm run recap:activity -- --year <year>`) first: it reads local AI client records read-only and writes the aggregate `data/recap-activity.json` (sessions, user turns, assistant replies, tool actions, and hourly, monthly, source and project breakdowns; background and sub-sessions are counted separately and kept out of the totals). Without that file, counts fall back to dated prompts in the monthly sample. Titles and summaries stay out of the film. Missing times or client names disable those charts.

**Token usage** prefers the local Magpie ledger (`magpie usage --csv all`, or `~/.config/magpie`). If unavailable, it falls back to local session record totals and labels them **Local session records · partial coverage**. Totals show cache reads separately from new input plus output, split by month, client and normalised model family (proxy aliases such as `group/all-*` or `magpie/...` are not treated as model names). Every number is labelled approximate. Set `NEON_RECAP_USAGE=local` to force the local fallback.

**Project cards and portrait** merge `data/memory-dossier-<year>.json` when present: up to 42 project cards, monthly cards and the writing portrait. Text is clipped and scrubbed before it enters the player.

The app extracts the theme (or heading) and up to two quotes from the matching year's Markdown letter in `reports/`, preferring the interface language. Check project cards, monthly cards, token usage and portrait in **Privacy preview**. Unchecked items stay out of the film, narration and poster. Reopen the preview with the shield. A manual export can use `buildRecapStats` with complete messages and pre-masked letter fields.

**Recap voice** is in **Settings**, just below the provider configuration. Pick **Recap narration mode**: **Silent · captions only** (default; each scene shows its complete text as a paragraph with the active sentence highlighted, without narrator or automatic music), **Local voice narration** (soft background music plays underneath) or **Background music only** (no narrator; each scene's complete text stays on screen as a paragraph). Then choose browser speech, Pokka Mini, NeuTTS Mini 1 or a custom service, save and reopen the recap. The standalone file defaults to silent captions with full on-screen text. Background music is synthesised locally with Web Audio; the player header toggles it and the chapter menu adjusts its volume (stored in localStorage).

**Download** uses the official Hugging Face source (`https://huggingface.co`) by default for both models: Pokka Mini comes from `bgub/pokka` and NeuTTS Mini 1 defaults to the official `neuphonic/neutts-mini-1` repository (which requires Hugging Face authorization and ships GGUF files, so specify a trusted compatible export under **Model source** for local narration). An optional `hf-mirror.com` mirror can be selected under **Model download source**. Downloads go to `data/recap-voice/`. Retry resumes the same revision and verifies file lengths and available digests. For Pokka use a verified compatible package in the app’s Python environment (`python -m pip install pokka-tts`). Piper ONNX and built-in Transformers Safetensors exports need `piper-tts` or `transformers torch numpy` respectively. Download completion confirms transfer only. Pokka Mini has been verified end to end with pokka-tts 1.2.0 offline (English, Simplified and Traditional Chinese). If local rendering fails the player falls back to local browser speech or, when no browser voice exists, to background music with full on-screen text.

Local inference runs offline. The optional OpenAI-compatible service accepts a base URL ending in `/v1` or a full `/audio/speech` endpoint and uses `tts-1`. Its key is stored in a local file with restricted permissions, without encryption. Changing the endpoint requires replacing or clearing a saved key. Only after confirmation in the preview does the service receive the key for authentication and the approved narration, one cue ahead at most. Audio stays in memory. Muting or reopening the preview cancels pending playback. Text already sent cannot be recalled.

At the end of the 16 chapters, select **Save poster (PNG)**. The browser renders a 1080 × 1920 image locally. It includes your message count, active days and longest streak. The title, annual theme, comment and wish appear only if supplied and checked. Review the image before sharing.

## 简体中文

点击主界面的**一键回顾**。本地服务优先读取 `data/stats.json`，找不到时再读取项目根目录的 `stats.json`。双击打开 `recap-demo.html` 时，请点击**选择 stats.json**。文件缺失或不可读时会标明虚拟演示，空年度仍按实际零值展示。

如无手工导出，打开回顾会从 `data/full-corpus.json` 自动生成本地 `data/stats.json`，输入变化后自动刷新。要获得完整计数，请先运行 `python3 scripts/recap_activity.py --year <年份>`（或 `npm run recap:activity -- --year <年份>`）：它只读扫描本机 AI 客户端记录，写入聚合文件 `data/recap-activity.json`（会话、用户提问轮数、助手回复数、工具动作数，以及按小时、月份、来源和项目的拆分；后台会话与子会话单独计数、不计入总量）。没有该文件时退回月度样本中有日期的提问口径。标题与摘要不进入影片，缺少时刻或来源时隐藏相应图表。

**Token 用量**优先读取本机 Magpie 账本（`magpie usage --csv all` 或 `~/.config/magpie`）。读不到时退回本地会话记录口径，并标注为**本地会话记录 · 覆盖不全**。总量中缓存读取单独列出，与新输入加输出分开；按月、按客户端、按归一后的模型族拆分（`group/all-*`、`magpie/...` 等代理别名不会当作模型名）。所有数字标注「约」。设置 `NEON_RECAP_USAGE=local` 可强制使用本地回退口径。

**项目卡与画像**在存在 `data/memory-dossier-<年份>.json` 时合并进来：最多 42 张项目卡、月度卡与写作画像。文字在进入播放器前会裁剪并脱敏。

按界面语言优先读取 `reports/` 下同年 Markdown 信件，摘取年度主题（缺失时取一级标题）及最多两句金句。请在**脱敏预览**中复核项目卡、月度卡、Token 用量和画像，取消勾选的内容不会进入画面、旁白和海报。点击盾牌可重新选择。手工导出可用 `buildRecapStats` 处理完整消息与已脱敏信件摘录。

**回顾语音模型**位于主**设置**页的 Provider 配置下方。先选择**回顾配音模式**：**静音（仅字幕，默认）**（无人声也不自动播放音乐，每一幕的全部字幕以完整段落显示并逐句高亮）、**本地人声旁白**（配轻柔背景音乐）或**仅背景音乐**（无人声，每一幕的全部字幕以完整段落显示）。再选择浏览器语音、Pokka Mini、NeuTTS Mini 1 或自定义服务，保存后重新打开回顾。双击打开的独立页面默认使用静音与完整画面文字。背景音乐由浏览器本地 Web Audio 合成；播放器右上角切换开关，分幕目录调节音量（保存在 localStorage）。

**下载**默认使用 Hugging Face 官方源（`https://huggingface.co`）：Pokka Mini 默认 `bgub/pokka`，NeuTTS Mini 1 默认官方仓库 `neuphonic/neutts-mini-1`（需 Hugging Face 授权且为 GGUF 格式，本地播报请在**模型来源**填写可信兼容导出仓库）。可在**模型下载源**选择可选镜像 `hf-mirror.com`。文件保存在 `data/recap-voice/`，重试会续传相同修订并核对长度及可用摘要。在应用的 Python 环境中安装已核实的兼容包（`python -m pip install pokka-tts`）。Piper ONNX 与 Transformers 内置 Safetensors 导出分别需要 `piper-tts` 或 `transformers torch numpy`。下载完成仅代表文件传输完成。Pokka Mini 已用 pokka-tts 1.2.0 离线实测通过（英文、简体中文、繁体中文）。合成失败会回退到浏览器本地语音；没有浏览器语音时改为仅背景音乐并显示完整文字。

本地推理离线运行。第三方兼容接口可填以 `/v1` 结尾的基础地址或完整的 `/audio/speech` 地址，使用 `tts-1`。密钥仅保存在本机受限权限文件中，未加密。更换地址需重新填写或清除已存密钥。仅在预览中确认后，才向该服务发送认证密钥和确认后的旁白，最多提前合成一句。音频只留在内存中。静音或返回预览会取消待播放内容，已发送文本无法撤回。

16 幕播放结束后点击**保存海报 (PNG)**。浏览器在本地生成 1080 × 1920 的图片，包含你发出的消息数、活跃天数和最长连续提问天数。年度称号、年度主题、画像评语和明年寄语仅在有内容且已勾选时显示。分享前请再检查海报。

## 繁體中文

點選主畫面的**一鍵回顧**。本機服務優先讀取 `data/stats.json`，找不到時再讀取專案根目錄的 `stats.json`。直接開啟 `recap-demo.html` 時，請按**選取 stats.json**。檔案缺失或無法讀取時會標明虛構示範，空年度仍按實際零值顯示。

如無手動匯出，開啟回顧會從 `data/full-corpus.json` 自動產生本機 `data/stats.json`，輸入變動後自動更新。要取得完整計數，請先執行 `python3 scripts/recap_activity.py --year <年份>`（或 `npm run recap:activity -- --year <年份>`）：它唯讀掃描本機 AI 用戶端記錄，寫入聚合檔 `data/recap-activity.json`（工作階段、使用者提問輪數、助手回覆數、工具動作數，以及按小時、月份、來源與專案的拆分；背景工作階段與子工作階段獨立計數、不計入總量）。沒有該檔案時退回月度樣本中有日期的提問口徑。標題與摘要不進入影片，缺少時間或來源時隱藏對應圖表。

**Token 用量**優先讀取本機 Magpie 帳本（`magpie usage --csv all` 或 `~/.config/magpie`）。讀不到時退回本機會話記錄口徑，並標示為**本機會話記錄 · 覆蓋不全**。總量中快取讀取單獨列出，與新輸入加輸出分開；按月、按用戶端、按歸一後的模型族拆分（`group/all-*`、`magpie/...` 等代理別名不會當作模型名）。所有數字標示「約」。設定 `NEON_RECAP_USAGE=local` 可強制使用本機回退口徑。

**專案卡與畫像**在存在 `data/memory-dossier-<年份>.json` 時合併進來：最多 42 張專案卡、月度卡與寫作畫像。文字在進入播放器前會裁剪並遮蔽。

依介面語言優先讀取 `reports/` 下同年 Markdown 信件，摘取年度主題（缺少時取一級標題）及最多兩則金句。請在**隱私預覽**中複核專案卡、月度卡、Token 用量和畫像，取消勾選的內容不會進入畫面、旁白和海報。按盾牌可重新選擇。手動匯出可用 `buildRecapStats` 處理完整訊息與已遮蔽的信件摘錄。

**回顧語音模型**位於主**設定**頁的 Provider 設定下方。先選擇**回顧配音模式**：**靜音（僅字幕，預設）**（無人聲也不自動播放音樂，每一幕的全部字幕以完整段落顯示並逐句突顯）、**本機人聲旁白**（配輕柔背景音樂）或**僅背景音樂**（無人聲，每一幕的全部字幕以完整段落顯示）。再選擇瀏覽器語音、Pokka Mini、NeuTTS Mini 1 或自訂服務，儲存後重新開啟回顧。直接開啟的獨立頁面預設使用靜音與完整畫面文字。背景音樂由瀏覽器本機 Web Audio 合成；播放器右上角切換開關，分幕目錄調節音量（存在 localStorage）。

**下載**預設使用 Hugging Face 官方來源（`https://huggingface.co`）：Pokka Mini 預設 `bgub/pokka`，NeuTTS Mini 1 預設官方儲存庫 `neuphonic/neutts-mini-1`（需 Hugging Face 授權且為 GGUF 格式，本機播報請在**模型來源**填寫可信的相容匯出儲存庫）。可在**模型下載來源**選擇可選鏡像 `hf-mirror.com`。檔案存放在 `data/recap-voice/`，重試會續傳相同修訂並核對長度及可用摘要。在應用程式的 Python 環境中安裝已核實的相容套件（`python -m pip install pokka-tts`）。Piper ONNX 與 Transformers 內建 Safetensors 匯出分別需要 `piper-tts` 或 `transformers torch numpy`。下載完成僅代表檔案傳輸完成。Pokka Mini 已用 pokka-tts 1.2.0 離線實測通過（英文、簡體中文、繁體中文）。合成失敗會回退到瀏覽器本機語音；沒有瀏覽器語音時改為僅背景音樂並顯示完整文字。

本機推論可離線執行。第三方相容介面可填以 `/v1` 結尾的基底網址或完整的 `/audio/speech` 網址，使用 `tts-1`。金鑰只儲存在本機權限受限的檔案中，未加密。變更網址需重新輸入或清除已儲存的金鑰。僅在預覽中確認後，才會向該服務傳送驗證金鑰和確認後的旁白，最多提前合成一句。音訊只留在記憶體中。靜音或返回預覽會取消待播放內容，已傳送的文字無法撤回。

16 幕播放結束後點選**儲存海報 (PNG)**。瀏覽器會在本機產生 1080 × 1920 的圖片，包含你傳送的訊息數、活躍天數和最長連續提問天數。年度稱號、年度主題、畫像評語和明年寄語僅在有內容且已勾選時顯示。分享前請再檢查海報。

## Example · 虚拟示例 · 虛構範例

```js
import { buildRecapStats } from './stats.mjs';

const stats = buildRecapStats([
  { client: 'Codex', role: 'user', conversationId: 1,
    timestamp: '2026-04-01T08:30:00Z', text: 'How can I improve animation?' }
], {
  year: 2026, timeZone: 'UTC', locale: 'en',
  letter: {
    theme: 'Motion',
    sentence: 'You learned to see small changes.',
    quotes: ['Start with a single frame.', 'Let the next frame surprise you.'],
    portrait: 'A careful observer',
    title: 'The Animator',
    comment: 'You noticed every pause.',
    wish: 'Keep making things move.'
  }
});
const json = JSON.stringify(stats);
```
