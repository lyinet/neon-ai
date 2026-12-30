# Year in AI · 年度回顾 · 年度回顧

## English

Open **Year in AI** in the app. The local server looks for `data/stats.json` first, then `stats.json` at the project root. If you open `recap-demo.html` directly, use **Choose stats.json**. Missing or unreadable summaries show a labelled fictional demo. An empty year is valid.

Supply the JSON result of `buildRecapStats` from complete, unsampled messages. The player does not scan or generate a summary. Include only reviewed, pre-masked text in the optional `letter` object. The player uses the first two quotes and keeps the original language of the excerpts. Open **Privacy preview** and uncheck anything to hide it from the film, local narration and poster. The shield reopens the preview. Selections last until the page reloads or you choose a new file.

## 简体中文

点击主界面的**一键回顾**。本地服务优先读取 `data/stats.json`，找不到时再读取项目根目录的 `stats.json`。双击打开 `recap-demo.html` 时，请点击**选择 stats.json**。文件缺失或不可读时会标明虚拟演示，空年度仍按实际零值展示。

文件内容为 `buildRecapStats` 根据未采样的完整消息生成的 JSON。页面本身不扫描或生成统计。可选的 `letter` 只填已审核脱敏的短摘录，金句取前两条，保留原文语言。在**脱敏预览**中取消勾选，画面、字幕、本地旁白和海报都会隐藏对应内容。点击盾牌可重新选择，刷新或换文件后重置。

## 繁體中文

點選主畫面的**一鍵回顧**。本機服務優先讀取 `data/stats.json`，找不到時再讀取專案根目錄的 `stats.json`。直接開啟 `recap-demo.html` 時，請按**選取 stats.json**。檔案缺失或無法讀取時會標明虛構示範，空年度仍按實際零值顯示。

檔案內容為 `buildRecapStats` 根據未取樣的完整訊息產生的 JSON。頁面本身不掃描或產生統計。選填的 `letter` 只放已審核及遮蔽的短摘錄，金句取前兩則，保留原文語言。在**隱私預覽**中取消勾選，畫面、字幕、本機旁白及海報都會隱藏對應內容。按盾牌可重新選擇，重新整理或換檔後重設。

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
