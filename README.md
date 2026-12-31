<div align="center">

<img src="https://img.shields.io/badge/2026-Year--End_Letter_Workshop-a8422b?style=for-the-badge&labelColor=27201b" alt="2026 Year-End Letter Workshop" />

# Year-in-AI Letter

**Local-First Personal AI Memory Archive & Art-Stationery Letter Workshop**

> *A year remembered, written on paper — to the person you are becoming.*  
> An open-source, **local-first, privacy-scrubbed, zero-API-key-friendly** workshop that turns a year of conversations across 20+ AI assistants into a heartfelt letter on handcrafted stationery.

<p>
  <a href="https://github.com/lyinet/neon-ai/stargazers"><img src="https://img.shields.io/github/stars/lyinet/neon-ai?style=flat-square&color=a8422b" alt="GitHub Stars" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-2c6e56?style=flat-square" alt="License MIT" /></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 18" />
  <img src="https://img.shields.io/badge/Python-%3E%3D3.10_stdlib-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python >= 3.10" />
  <img src="https://img.shields.io/badge/OS-macOS_%7C_Windows_%7C_Linux-4e433a?style=flat-square" alt="Cross Platform" />
  <img src="https://img.shields.io/badge/Protocol-MCP_%7C_Agent_Skill-9b6a1e?style=flat-square" alt="MCP & Agent Skill" />
  <img src="https://img.shields.io/badge/API_Key-Optional_(Zero--Key)-2c6e56?style=flat-square" alt="Zero API Key Supported" />
</p>

<p>
  <strong>English</strong> ·
  <a href="./README.zh-CN.md">简体中文</a> ·
  <a href="#-one-line-install">One-Line Install</a> ·
  <a href="#-screenshots">Screenshots</a> ·
  <a href="#-zero-api-key-mode">Zero API Key</a> ·
  <a href="#-architecture--privacy">Architecture & Privacy</a> ·
  <a href="./CHANGELOG.md">Changelog</a>
</p>

<br />

<img src="./docs/screenshots/hero-letter.jpg" width="92%" alt="Vintage Kraft English Year-End Letter preview" />

<sub><em>▲ Real 2026 English year-end letter rendered on Vintage Kraft Stationery with Caveat handwriting, seamless bilingual navigation, and zero KPI jargon.</em></sub>

</div>

<br />

## ⚡ One-Line Install

Requirements: **Node.js `>= 18`** (the test suite requires Node.js `>= 24`; see [Running Tests](#-running-tests)) · **Python `>= 3.10`** (stdlib only — zero `pip install`).

### macOS / Linux (One-Line Installer)

```bash
curl -fsSL https://raw.githubusercontent.com/lyinet/neon-ai/main/install.sh | bash
```

### Windows (PowerShell One-Line Installer)

```powershell
irm https://raw.githubusercontent.com/lyinet/neon-ai/main/install.ps1 | iex
```

> Both installers work **even without Git**, automatically download the repo to `~/.year-in-ai-letter`, install dependencies, build `dist/`, register a `year-letter` shortcut command, and launch the bilingual welcome guide in your browser.

### More Ways to Launch

- **Run via `npx` (zero persistent folder):**
  ```bash
  npx github:lyinet/neon-ai --welcome
  ```
- **No-Terminal Double-Click (GitHub Releases):** Download the prebuilt archive from [Releases](https://github.com/lyinet/neon-ai/releases), extract it, and double-click `start-mac.command` (macOS) or `start-windows.bat` (Windows).
- **Let Your AI Install It:** Paste this sentence into **Claude Code, WorkBuddy, Cursor, or Codex**:
  > *"Clone https://github.com/lyinet/neon-ai, run `npm install && npm run build`, install the `year-in-ai-letter` skill via `bash skill/year-in-ai-letter/install.sh`, and start the workshop with `node dist/cli.js --welcome`."*
- **Manual Clone:**
  ```bash
  git clone https://github.com/lyinet/neon-ai.git
  cd neon-ai
  npm install && npm run build
  npm run doctor   # check Node, Python, build outputs, corpus, AI config & clients
  npm run cli      # auto-picks a free port (3000..3030) and opens your browser
  ```

> **Note**: `.env.local` is **optional**. Skip it completely when using Zero-API-Key Agent Skill / MCP mode or local signed-in CLIs (`claude` / `gemini` / `codex`). Copy `.env.example` to `.env.local` only if you want Neon AI Gateway or Postgres archiving.

---

## ✨ Why This Project Exists

Most "year-in-review" dashboards feel like cold spreadsheets: *"You sent 1,248 prompts and opened your top app 312 times."*  
What actually matters at the end of a year is **what kept you awake at 2 AM, the projects you refused to settle on, the weird detours that revealed your real curiosity, and the quiet fatigue between the lines.**

| Typical AI Wrapped | Year-in-AI Letter Workshop |
| :--- | :--- |
| 📊 Tool-usage leaderboards & prompt counts | ✉️ A **1,800–3,000 word** (or 3,000–5,000 Chinese char) candid, warm letter spanning your whole year |
| ☁️ Upload raw chat logs to a random cloud site | 🛡️ **Strict read-only local scan + 15 local regex redaction rules** before anything leaves your device |
| 🔑 Mandatory API keys & proxy configs | 🔌 Built-in **Agent Skill & stdio MCP Server** — borrow the AI client you already signed into |
| 📄 Flat markdown dump | 🖋️ **7 handcrafted Chinese & Western stationeries**, AI template design, **wax-seal envelope**, **2x quote posters**, & **2027 time capsules** |

---

## 🎬 One-click animated recap

**Year in AI** turns a year of conversations into 16 short chapters running four to six minutes. See when you were most active, which tools you used, an annual token ledger (split by month, client and normalised model family, with cache reads listed separately from new input plus output), interaction totals (turns, sessions, assistant replies and tool actions), your rhythm and main tools, the projects you built, monthly memories and how your questions changed. Add excerpts from your letter to finish with a title and a theme for the year. The interface starts in English and remembers your choice of English, Simplified Chinese or Traditional Chinese.

1. Open **Year in AI** in the app. When no manual stats file exists, the app builds `data/stats.json` from the existing local scan and matching letter. For complete session, turn and tool-action counts, run `python3 scripts/recap_activity.py --year <year>` first (or `npm run recap:activity -- --year <year>`). Token usage has two modes: it prefers the local Magpie ledger and labels its source; if unavailable, it falls back to local session records and clearly labels them **partial coverage** in the app. To use your own summary, open [recap-demo.html](./recap-demo.html) and select **Choose stats.json**. See [data and voice setup](./recap/README.md).
2. Open **Privacy preview**. Hide any individual item you want to omit (project cards, monthly cards, token usage, portrait, letter excerpts), then select **Play my recap**. Use the shield to review your choices again.
3. At the end, select **Save poster (PNG)**. The 1080 × 1920 poster shows your message count, active days and longest streak. Your title, annual theme, comment and wish appear only when provided and approved.

**Narration.** In **Settings → Recap voice**, pick **Recap narration mode**: **Silent · captions only** (default; the player shows each scene as a complete on-screen paragraph with the active sentence highlighted, with no voice and no automatic music), **Local voice narration** (includes soft background music) or **Background music only** (no voice; full on-screen text). Choose one narrator: local browser speech, **Pokka Mini** (**bgub/pokka**; verified offline with `python -m pip install pokka-tts`), **NeuTTS Mini 1** (**neuphonic/neutts-mini-1**, whose official repository needs Hugging Face authorization and ships GGUF files, so a trusted compatible export can override it), or an OpenAI-compatible speech service. Models download from the official Hugging Face source by default; an optional hf-mirror.com mirror can be selected. Save and reopen the recap. If a narrator is unavailable, playback switches to background music with full on-screen text. Background music is synthesised locally in the browser with Web Audio (no audio files, no network) and can be toggled from the player header or its chapter menu, where its volume is adjustable. Local models need a [compatible Python runtime](./recap/README.md).

**Privacy.** Use pre-redacted excerpts. Unchecked items stay out of the animation, captions, narration and PNG. The browser creates the image locally. A custom voice service receives approved narration only with your consent for that playback. Review the PNG before sharing it.

<p align="center">
  <img src="./docs/screenshots/recap-demo.png" width="300" alt="Year in AI demo poster with a fictional title, theme and activity counts" />
</p>

---

## 📸 Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/poster-studio.jpg" alt="Quote Poster Studio 2x PNG preview" /><br />
      <sub><strong>Quote Poster Studio (2x PNG)</strong><br />Auto-extracts quotes onto 7 stationery skins with AI art (<code>3:4</code> / <code>1:1</code> / <code>16:9</code>)</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/envelope-unseal.jpg" alt="Vintage wax-seal envelope unsealing ritual" /><br />
      <sub><strong>Wax-Seal Unsealing Ritual</strong><br />3D embossed vermilion wax seal with smooth flap-open animation</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/welcome-en.jpg" alt="Bilingual Welcome Guide English" /><br />
      <sub><strong>Bilingual Welcome Guide (English)</strong><br />Eastern rice paper meets Western parchment on first launch</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/welcome-zh.jpg" alt="Bilingual Welcome Guide Chinese" /><br />
      <sub><strong>Bilingual Welcome Guide (Chinese)</strong><br />One-click switch updates UI, stationery, and prompts live</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="./docs/screenshots/stationery-workshop.jpg" width="96%" alt="Stationery Template Gallery and Multi-Provider AI settings" /><br />
      <sub><strong>Stationery Gallery · AI Magic Studio · 4-Role Multi-Provider Setup</strong><br />7 built-in Chinese & Western handwritten templates, AI custom style generation, and flexible Writer / Mapper / Template / Illustrator routing</sub>
    </td>
  </tr>
</table>

### 🖥️ App Walkthrough (English UI)

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/workshop-home-en.png" alt="Year-in-AI Letter workshop home with a synthetic sample letter" /><br />
      <sub><strong>Workshop Home</strong><br />Synthetic sample letter on Vintage Kraft Stationery, with stationery switching and one-click actions</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/letter-preview-en.png" alt="Focused reading view of the English letter" /><br />
      <sub><strong>Focus Reading View</strong><br />Distraction-free letter page with print, Markdown download and poster actions</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/settings-ai-models-en.png" alt="Multi-provider AI settings with searchable relay model list" /><br />
      <sub><strong>Multi-Provider AI Settings</strong><br />Compatible relay URL, masked saved key status and a searchable list of fetched models (synthetic example)</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/recap-cover-en.png" alt="Year in AI recap cover with fictional demo data" /><br />
      <sub><strong>Year in AI · Cover</strong><br />16-chapter recap with privacy preview and fictional demo data</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/recap-token-ledger-en.png" alt="Token ledger chapter of the Year in AI recap" /><br />
      <sub><strong>Token Ledger Chapter</strong><br />Cache reads listed separately from new input + output, shown with fictional demo data</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/recap-rhythm-en.png" alt="Where you asked chapter of the Year in AI recap" /><br />
      <sub><strong>Where You Asked</strong><br />Client share chapter in the animated recap (fictional demo data)</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/recap-silent-subtitles-en.png" alt="Silent captions chapter of the Year in AI recap" /><br />
      <sub><strong>Silent · Captions Only</strong><br />Default narration mode with full on-screen text and highlighted sentence (fictional demo data)</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/terminal-cli-en.png" alt="Terminal output of the npm test suite passing" /><br />
      <sub><strong>Test Suite</strong><br /><code>npm test</code> passing in a terminal</sub>
    </td>
  </tr>
</table>

---

## 🖋️ 7 Handcrafted Stationery Templates

| Template | Style | Craft & Typography Highlights | Locale |
| :--- | :--- | :--- | :---: |
| **Imperial Rice Paper** (`cn-guofeng`) | Chinese Classic | Warm Xuan texture, vermilion double border, corner motifs, vertical seal | ZH |
| **Classic Grid Manuscript** (`cn-gaozhi`) | Manuscript Grid | True per-cell manuscript locking, celadon ink grid, 2-em indent | ZH |
| **Ivory Ruled Letterhead** (`cn-classic`) | Classic Letter | Pixel-locked ink rules that never drift after illustrations | ZH |
| **Ink Brush Note** (`cn-handwriting`) | Cotton Paper | Deckled cotton fiber paper, flowing Chinese brush script | ZH |
| **Aged Parchment Folio** (`en-parchment`) | Western Vintage | Scorched vellum edges, gilt-brown borders, 3D wax seal | EN |
| **Vintage Kraft Stationery** (`en-kraft`) | Craft Journal | Fibrous kraft paper, stitched border, Caveat handwriting | EN |
| **Tailored Linen Letter** (`en-linen`) | Minimal Linen | Cross-woven linen texture, deep navy ink, graceful script headings | EN |

> Want something uniquely yours? Open **Settings → AI Stationery Magic Studio**, describe any mood (*"Victorian typewriter dossier"* or *"Kyoto sakura washi paper"*), and generate a safe, sanitized custom stationery live.

---

## 🔌 Zero-API-Key Mode

Don't want to configure API keys or relay endpoints? Reuse any AI assistant you already have signed in (**Claude Code, WorkBuddy, Doubao, Cursor, Codex, Antigravity, OpenCode**):

### Option 1: Install the Standard Agent Skill (`year-in-ai-letter`)

Open the **Skill / MCP** tab in the web app to install with one click, or run:

```bash
# Preview detected local client directories
bash skill/year-in-ai-letter/install.sh --dry-run

# Install into all detected local clients
bash skill/year-in-ai-letter/install.sh
```

You can also download `year-in-ai-letter-skill.zip` directly from the web UI or copy ready-to-use prompts for Doubao / WorkBuddy.

### Option 2: Connect the Stdio MCP Server (JSON-RPC 2.0)

Add this block to WorkBuddy, Claude Desktop, or Cursor (copy the exact absolute path and test the handshake live inside the **Skill / MCP** tab):

```json
{
  "mcpServers": {
    "year-in-ai-letter": {
      "command": "node",
      "args": ["/path/to/neon-ai/dist/mcp-server.js"]
    }
  }
}
```

**6 exposed standard MCP tools:**

| Tool | Description |
| :--- | :--- |
| `scan_ai_memories` | Read-only scan across local AI clients & `imports/`, scrubbed into `full-corpus.json` |
| `get_memory_context` | Returns redacted project arcs, monthly timelines, and writing guidance for zero-key drafting |
| `import_external_memory` | Safely saves exported summaries from Doubao, WorkBuddy, ChatGPT, etc. into `imports/` |
| `list_letter_templates` | Lists all 7 built-in stationeries plus custom AI-generated templates |
| `render_and_save_letter` | Renders a host-written draft into printable stationery HTML & saves/archives it |
| `illustrate_letter` | Generates 1–3 bespoke editorial illustrations matching the chosen stationery |

---

## 🏗️ Architecture & Privacy

```mermaid
flowchart LR
  A["20+ Local AI Clients<br/>(strict mode=ro read-only)"] --> C["15 Local Redaction Rules<br/>(keys / pwds / phones / emails / paths)"]
  B["Encrypted / Cloud Apps<br/>(manual import via prompts)"] --> C
  C --> D["Map Stage<br/>Project Cards & Monthly Arcs"]
  D --> E["Reduce Stage<br/>Definitive 2026 Letter (ZH/EN)"]
  E --> F["7 Stationeries & AI Art<br/>(2x Posters / Wax Seal / Capsule)"]
  F --> G["Local HTML/MD Keepsake<br/>(optional Postgres Archive)"]
```

### 15 Local Redaction Rules

Before any text hits disk or reaches an LLM, local regex scrubbing removes:

- **Secrets & credentials**: API keys (`sk-`, `ghp_`, `AIza`, `AKIA`), Bearer tokens, JWTs, database URIs, `sshpass`, labeled & unlabeled server passwords
- **PII & network**: phone numbers, emails, IPv4 addresses, 32+ char hashes
- **Machine paths**: macOS `/Users/<name>`, Linux `/home/<name>`, Windows `C:\Users\<name>`, and `AppData\Local\Temp`

> **No encryption bypass**: Encrypted/cloud-only apps are labeled honestly and supplemented only via user-approved files placed in `imports/`. Custom API keys are stored locally in `data/settings.json` with `0o600` permissions (never returned in plaintext). `.gitignore` strictly excludes `.env*`, `data/`, `reports/`, `imports/`, and `.neon`.

---

## 🌐 Cross-Platform Support

| OS | Runtime & Browser Launch | Scanned Directories |
| :--- | :--- | :--- |
| **macOS** | `python3` / `open` / `start-mac.command` | `~/Library/Application Support`, `~/.local/share` |
| **Windows** | `python` → `py -3` / `cmd start` / `start-windows.bat` | `%APPDATA%`, `%LOCALAPPDATA%`, backslash & drive-letter safe |
| **Linux** | `python3` / `xdg-open` / `npm run cli` | `~/.config`, `~/.local/share` |

<details>
<summary><strong>Expand: Supported 20+ AI Clients & Manual Import Sources</strong></summary>

<br />

- **Auto Read-Only Scan (SQLite `mode=ro` & streaming JSONL)**: Claude Code, Devin CLI, Cursor, Codex, OpenCode, Trae CN, WorkBuddy, Phanthy Code, T3 Code, Antigravity, Gemini CLI, DeepSeek Harness, MimoCode, CodeArts, Pi, ZCode, LobeHub, OpenBot, Qoder, Qoder CN, Kiro, Qwen Code, Grok CLI.
- **Manual Import (7 built-in bilingual guide prompts)**: Doubao, DoubaoWork, ChatGPT, Claude, Gemini, Kimi, Hark (`.json`, `.jsonl`, `.md`, `.txt`, `.csv`).

</details>

<details>
<summary><strong>Expand: Full CLI Reference</strong></summary>

```bash
# Full read-only scan -> redacted data/full-corpus.json
npm run extract:full

# Filter by category or source name
python3 scripts/extract_full.py --categories "coding,import"
python3 scripts/extract_full.py --sources "Claude Code,Devin CLI,Official Imports"
python3 scripts/extract_full.py --exclude "T3 Code,ZCode"

# Full Map-Reduce pipeline: scan -> dossier -> letter -> render -> archive
npm run review

# Fast rewrite reusing existing corpus/dossier for an English Vintage Kraft letter
npm run review:fast
node dist/run-letter.js --skip-extract --reuse-dossier --lang en --template en-kraft

# Render a Markdown draft directly onto art stationery
node dist/render-cli.js --list-templates
node dist/render-cli.js --input draft.md --template en-parchment --source "Cursor"

# Main CLI (--port / --no-open / --welcome / --lang / --doctor / --mcp / --scan)
node dist/cli.js --help

# Start the stdio MCP Server
npm run mcp
```

</details>

---

## 🧪 Running Tests

The test suite requires **Node.js `>= 24`**: `tests/*.test.mjs` import `src/*.ts` directly and rely on Node's built-in TypeScript type stripping (no extra loader or precompilation). Tests use synthetic fixtures and temporary local directories only; they never read real conversations or keys.

```bash
npm test                                  # run all tests/*.test.mjs
python3 tests/recap-voice-python.py       # Python recap voice helper tests
python3 tests/recap-activity-python.py    # Python recap activity aggregation tests
npm run build                             # compile TypeScript into dist/
```

---

## 🤝 Contributing & License

- Share new client storage paths, custom stationery presets, or bug reports via [GitHub Issues](https://github.com/lyinet/neon-ai/issues) and Pull Requests.
- See [CHANGELOG.md](./CHANGELOG.md) for release notes.
- Released under the [MIT License](./LICENSE).

<div align="center">

<br />

*May every question you cared enough to ask find its way back to you at year's end, and light up the year ahead.*

If this workshop resonated with you, consider leaving a **⭐ Star** on GitHub.

</div>
