# Year in AI · 年度回顾 · 年度回顧

## English

Open **Year in AI** in the app. The local server looks for `data/stats.json` first, then `stats.json` at the project root. If you open `recap-demo.html` directly, use **Choose stats.json**. Missing or unreadable summaries show a labelled fictional demo. An empty year is valid.

If neither manual export exists, opening the recap generates a private `data/stats.json` from `data/full-corpus.json` and refreshes it when inputs change. Counts cover dated prompts in the monthly sample, falling back to project items. Titles and summaries are excluded. Missing times or client names disable those charts. The app extracts the theme (or heading) and up to two quotes from the matching year's Markdown letter in `reports/`, preferring the interface language. Check these excerpts in **Privacy preview**. Unchecked items stay out of the film, narration and poster. Reopen the preview with the shield. A manual export can use `buildRecapStats` with complete messages and pre-masked letter fields.

**Recap voice** is in **Settings**, just below the provider configuration. Choose browser speech, Pokka Mini, NeuTTS Mini 1 or a custom service, save the voice and reopen the recap. The standalone file uses local browser speech only.

**Download** uses `bgub/pokka` on Hugging Face by default. For NeuTTS Mini 1, specify a trusted compatible export under **Model source**. Downloads go to `data/recap-voice/`. Retry resumes the same revision and verifies file lengths and available digests. For Pokka use a verified compatible package in the app’s Python environment (`python -m pip install pokka-tts`). Piper ONNX and built-in Transformers Safetensors exports need `piper-tts` or `transformers torch numpy` respectively. Download completion confirms transfer only. The original Pokka runtime and weights still need an end-to-end compatibility check. If local rendering fails the player uses local browser speech or captions.

Local inference runs offline. The optional OpenAI-compatible service accepts a base URL ending in `/v1` or a full `/audio/speech` endpoint and uses `tts-1`. Its key is stored in a local file with restricted permissions, without encryption. Changing the endpoint requires replacing or clearing a saved key. Only after confirmation in the preview does the service receive the key for authentication and the approved narration, one cue ahead at most. Audio stays in memory. Muting or reopening the preview cancels pending playback. Text already sent cannot be recalled.

At the end of the 12 chapters, select **Save poster (PNG)**. The browser renders a 1080 × 1920 image locally. It includes your message count, active days and longest streak. The title, annual theme, comment and wish appear only if supplied and checked. Review the image before sharing.

## 简体中文

点击主界面的**一键回顾**。本地服务优先读取 `data/stats.json`，找不到时再读取项目根目录的 `stats.json`。双击打开 `recap-demo.html` 时，请点击**选择 stats.json**。文件缺失或不可读时会标明虚拟演示，空年度仍按实际零值展示。

如无手工导出，打开回顾会从 `data/full-corpus.json` 自动生成本地 `data/stats.json`，输入变化后自动刷新。仅统计月度样本中有日期的提问，月度为空时回退到项目列表。排除标题与摘要，缺少时刻或逐条来源时隐藏相应图表。按界面语言优先读取 `reports/` 下同年 Markdown 信件，摘取年度主题（缺失时取一级标题）及最多两句金句。请在**脱敏预览**中复核，取消勾选的内容不会进入画面、旁白和海报。点击盾牌可重新选择。手工导出可用 `buildRecapStats` 处理完整消息与已脱敏信件摘录。

**回顾语音模型**位于主**设置**页的 Provider 配置下方。可选浏览器语音、Pokka Mini、NeuTTS Mini 1 或自定义服务。保存语音设置后重新打开回顾。双击打开的独立页面只使用浏览器本地语音。

**下载**默认使用 Hugging Face 的 `bgub/pokka`。NeuTTS Mini 1 请在**模型来源**填写可信兼容仓库。文件保存在 `data/recap-voice/`，重试会续传相同修订并核对长度及可用摘要。在应用的 Python 环境中安装已核实的兼容包（`python -m pip install pokka-tts`）。Piper ONNX 与 Transformers 内置 Safetensors 导出分别需要 `piper-tts` 或 `transformers torch numpy`。下载完成仅代表文件传输完成，原版 Pokka 与运行时尚待实机验证。合成失败会使用浏览器本地语音或字幕。

本地推理离线运行。第三方兼容接口可填以 `/v1` 结尾的基础地址或完整的 `/audio/speech` 地址，使用 `tts-1`。密钥仅保存在本机受限权限文件中，未加密。更换地址需重新填写或清除已存密钥。仅在预览中确认后，才向该服务发送认证密钥和确认后的旁白，最多提前合成一句。音频只留在内存中。静音或返回预览会取消待播放内容，已发送文本无法撤回。

12 幕播放结束后点击**保存海报 (PNG)**。浏览器在本地生成 1080 × 1920 的图片，包含你发出的消息数、活跃天数和最长连续提问天数。年度称号、年度主题、画像评语和明年寄语仅在有内容且已勾选时显示。分享前请再检查海报。

## 繁體中文

點選主畫面的**一鍵回顧**。本機服務優先讀取 `data/stats.json`，找不到時再讀取專案根目錄的 `stats.json`。直接開啟 `recap-demo.html` 時，請按**選取 stats.json**。檔案缺失或無法讀取時會標明虛構示範，空年度仍按實際零值顯示。

如無手動匯出，開啟回顧會從 `data/full-corpus.json` 自動產生本機 `data/stats.json`，輸入變動後自動更新。僅統計月度樣本中有日期的提問，月份為空時改用專案清單。排除標題與摘要，缺少時間或逐筆來源時隱藏對應圖表。依介面語言優先讀取 `reports/` 下同年 Markdown 信件，摘取年度主題（缺少時取一級標題）及最多兩則金句。請在**隱私預覽**中複核，取消勾選的內容不會進入畫面、旁白和海報。按盾牌可重新選擇。手動匯出可用 `buildRecapStats` 處理完整訊息與已遮蔽的信件摘錄。

**回顧語音模型**位於主**設定**頁的 Provider 設定下方。可選擇瀏覽器語音、Pokka Mini、NeuTTS Mini 1 或自訂服務。儲存語音設定後重新開啟回顧。直接開啟的獨立頁面只使用瀏覽器本機語音。

**下載**預設使用 Hugging Face 的 `bgub/pokka`。NeuTTS Mini 1 請在**模型來源**填寫可信的相容儲存庫。檔案存放在 `data/recap-voice/`，重試會續傳相同修訂並核對長度及可用摘要。在應用程式的 Python 環境中安裝已核實的相容套件（`python -m pip install pokka-tts`）。Piper ONNX 與 Transformers 內建 Safetensors 匯出分別需要 `piper-tts` 或 `transformers torch numpy`。下載完成僅代表檔案傳輸完成，原版 Pokka 與執行環境尚待實機驗證。合成失敗會使用瀏覽器本機語音或字幕。

本機推論可離線執行。第三方相容介面可填以 `/v1` 結尾的基底網址或完整的 `/audio/speech` 網址，使用 `tts-1`。金鑰只儲存在本機權限受限的檔案中，未加密。變更網址需重新輸入或清除已儲存的金鑰。僅在預覽中確認後，才會向該服務傳送驗證金鑰和確認後的旁白，最多提前合成一句。音訊只留在記憶體中。靜音或返回預覽會取消待播放內容，已傳送的文字無法撤回。

12 幕播放結束後點選**儲存海報 (PNG)**。瀏覽器會在本機產生 1080 × 1920 的圖片，包含你傳送的訊息數、活躍天數和最長連續提問天數。年度稱號、年度主題、畫像評語和明年寄語僅在有內容且已勾選時顯示。分享前請再檢查海報。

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
