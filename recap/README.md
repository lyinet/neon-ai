# Year in AI · 年度回顾 · 年度回顧

## English

Open **Year in AI** in the app. The local server looks for `data/stats.json` first, then `stats.json` at the project root. If you open `recap-demo.html` directly, use **Choose stats.json**. Missing or unreadable summaries show a labelled fictional demo. An empty year is valid.

Supply the JSON result of `buildRecapStats` from complete, unsampled messages. The player does not scan or generate a summary. Include only reviewed, pre-masked text in the optional `letter` object. The player uses the first two quotes and keeps the original language of the excerpts. Open **Privacy preview** and uncheck anything to hide it from the film, narration and poster. The shield reopens the preview. Selections last until the page reloads or you choose a new file.

**Recap voice** is in **Settings**, just below the provider configuration. Choose browser speech, Pokka Mini, NeuTTS Mini 1 or a custom service, save the voice and reopen the recap. The standalone file uses local browser speech only.

**Download** searches Hugging Face for one exact model name. You can enter a trusted `owner/repository` under **Model source**. No official repository is pinned. The names, sizes and license label are supplied by the project. Compatibility of the two original models remains unverified. The downloader accepts root-level Piper ONNX with its `.onnx.json` or a built-in Transformers speech model with `config.json` and Safetensors. Install the matching Python runtime (`piper-tts` or `transformers`, `torch` and the model’s local dependencies) in the interpreter used by the app. A completed download confirms file transfer only. Unsupported models and missing runtimes fall back to a local browser voice or captions.

Local inference runs offline. The optional OpenAI-compatible service accepts a base URL ending in `/v1` or a full `/audio/speech` endpoint and uses `tts-1`. Its key is stored in a local file with restricted permissions, without encryption. Changing the endpoint requires replacing or clearing a saved key. Only after confirmation in the preview does the service receive the key for authentication and the approved narration, one cue ahead at most. Audio stays in memory. Muting or reopening the preview cancels pending playback. Text already sent cannot be recalled.

At the end of the 12 chapters, select **Save poster (PNG)**. The browser renders a 1080 × 1920 image locally. It includes your message count, active days and longest streak. The title, annual theme, comment and wish appear only if supplied and checked. Review the image before sharing.

## 简体中文

点击主界面的**一键回顾**。本地服务优先读取 `data/stats.json`，找不到时再读取项目根目录的 `stats.json`。双击打开 `recap-demo.html` 时，请点击**选择 stats.json**。文件缺失或不可读时会标明虚拟演示，空年度仍按实际零值展示。

文件内容为 `buildRecapStats` 根据未采样的完整消息生成的 JSON。页面本身不扫描或生成统计。可选的 `letter` 只填已审核脱敏的短摘录，金句取前两条，保留原文语言。在**脱敏预览**中取消勾选，画面、字幕、旁白和海报都会隐藏对应内容。点击盾牌可重新选择，刷新或换文件后重置。

**回顾语音模型**位于主**设置**页的 Provider 配置下方。可选浏览器语音、Pokka Mini、NeuTTS Mini 1 或自定义服务。保存语音设置后重新打开回顾。双击打开的独立页面只使用浏览器本地语音。

点击**下载**时按模型名在 Hugging Face 查找唯一匹配，也可在**模型来源**中指定可信的 `作者/仓库`。目前未固定官方仓库，名称、容量和许可标注来自项目需求，两款原始模型的兼容性尚未核实。支持仓库根目录下的 Piper ONNX 与同名 `.onnx.json`，或含 `config.json` 和 Safetensors 的 Transformers 内置语音模型。应用使用的 Python 需安装相应运行环境（`piper-tts`，或 `transformers`、`torch` 及模型所需的本地依赖）。已下载仅表示文件传输完成。缺少运行环境或格式不兼容时，自动使用浏览器本地语音或字幕。

本地推理离线运行。第三方兼容接口可填以 `/v1` 结尾的基础地址或完整的 `/audio/speech` 地址，使用 `tts-1`。密钥仅保存在本机受限权限文件中，未加密。更换地址需重新填写或清除已存密钥。仅在预览中确认后，才向该服务发送认证密钥和确认后的旁白，最多提前合成一句。音频只留在内存中。静音或返回预览会取消待播放内容，已发送文本无法撤回。

12 幕播放结束后点击**保存海报 (PNG)**。浏览器在本地生成 1080 × 1920 的图片，包含你发出的消息数、活跃天数和最长连续提问天数。年度称号、年度主题、画像评语和明年寄语仅在有内容且已勾选时显示。分享前请再检查海报。

## 繁體中文

點選主畫面的**一鍵回顧**。本機服務優先讀取 `data/stats.json`，找不到時再讀取專案根目錄的 `stats.json`。直接開啟 `recap-demo.html` 時，請按**選取 stats.json**。檔案缺失或無法讀取時會標明虛構示範，空年度仍按實際零值顯示。

檔案內容為 `buildRecapStats` 根據未取樣的完整訊息產生的 JSON。頁面本身不掃描或產生統計。選填的 `letter` 只放已審核及遮蔽的短摘錄，金句取前兩則，保留原文語言。在**隱私預覽**中取消勾選，畫面、字幕、旁白及海報都會隱藏對應內容。按盾牌可重新選擇，重新整理或換檔後重設。

**回顧語音模型**位於主**設定**頁的 Provider 設定下方。可選擇瀏覽器語音、Pokka Mini、NeuTTS Mini 1 或自訂服務。儲存語音設定後重新開啟回顧。直接開啟的獨立頁面只使用瀏覽器本機語音。

按下**下載**時會依模型名稱在 Hugging Face 尋找唯一相符的項目，也可在**模型來源**指定可信的 `作者/儲存庫`。目前未固定官方儲存庫，名稱、容量和授權標示來自專案需求，兩款原始模型的相容性尚未核實。支援儲存庫根目錄下的 Piper ONNX 及同名 `.onnx.json`，或含 `config.json` 和 Safetensors 的 Transformers 內建語音模型。應用程式使用的 Python 需安裝對應的執行環境（`piper-tts`，或 `transformers`、`torch` 及模型所需的本機相依套件）。已下載僅表示檔案傳輸完成。缺少執行環境或格式不相容時，自動使用瀏覽器本機語音或字幕。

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
