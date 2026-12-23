# 2026 Year-End Letter · Private Stationery Workshop

[中文文档](./README.md)

> **A year remembered, written on paper.**  
> A **local-first, privacy-redacted, zero-API-key-ready** personal AI memory archive and year-end letter studio.

Instead of reducing your year to cold prompt counts or tool leaderboards, **Year-in-AI Letter** performs a **strictly read-only** scan across 20+ local AI assistants (plus guided imports from encrypted or cloud tools like Doubao, ChatGPT, Claude, Gemini, and Kimi), scrubs sensitive data locally with **15 privacy redaction rules**, and synthesizes your projects, detours, highs, exhaustion, and blind spots via **Map-Reduce** into a deeply personal letter—rendered on **7 museum-grade Chinese & Western art stationeries** with **bespoke AI illustrations**, a **vintage wax-seal unsealing ritual**, an **HD Quote Poster Studio**, a **2026 Soul Portrait**, and a **2027 Reply Time Capsule**.

---

## Highlights

- **No Tool Leaderboards, No Corporate KPI Tone**: Weaves your actual year—projects, late-night questions, creative detours, recurring tensions, and quiet turning points—into a candid 1,800–3,000 word English letter (or 3,000–5,000 Chinese chars).
- **20+ Local Sources + Multi-Format Guided Imports**:
  - Read-only scanners for Claude Code, Devin CLI, Cursor, Codex, OpenCode, Trae CN, WorkBuddy, Phanthy Code, T3 Code, Antigravity, Gemini CLI, DeepSeek Harness, MimoCode, CodeArts, Pi, ZCode, LobeHub, OpenBot, Qoder, Kiro, and Qwen.
  - Built-in bilingual guided export prompts for encrypted/cloud assistants (Doubao, DoubaoWork, ChatGPT, Claude, Gemini, Kimi, Hark) supporting `.json` (including official ChatGPT/Claude exports), `.jsonl`, `.md`, `.txt`, and `.csv`.
- **15-Rule Local Privacy Redaction**: Automatically redacts API keys (`sk-`/`ghp_`/`AIza`/`AKIA`), Bearer tokens, JWTs, database URIs, `sshpass` flags, explicit & prefix-less server passwords, phone numbers, email addresses, IPv4 addresses, 32+ char hex hashes, and local home paths before any text leaves your machine.
- **7 Built-in Art Stationeries + AI Template Studio + Editorial Illustrations**:
  - Western: `Aged Parchment Folio` (3D wax seal), `Vintage Kraft Stationery`, `Tailored Linen Letter`
  - Chinese: `Imperial Rice Paper`, `Classic Grid Manuscript` (line-locked grid), `Ivory Ruled Letterhead`, `Ink Brush Note`
  - Describe any style in plain text to generate sanitized custom stationery live, and paint bespoke editorial illustrations ready for printable HTML/PDF export.
- **Zero-API-Key Mode (Standard Agent Skill + MCP Server)**: Don't want to configure API keys? Install the bundled `year-in-ai-letter` Agent Skill into WorkBuddy, Claude Code, Codex, Cursor, Antigravity, or OpenCode—or connect our zero-dependency stdio MCP Server (6 tools)—so your already-signed-in AI writes and renders the letter directly.
- **Tactile, Shareable Keepsake Features**:
  - **One-Click Bilingual UI (`中 / EN`)** & vintage welcome onboarding
  - **Wax-Seal Envelope Unsealing Ritual**
  - **2x HD Quote Poster Studio** (Canvas export in `3:4`, `1:1`, and `16:9` PNG with curated quotes and optional AI illustrations)
  - **2026 Soul Portrait & Curiosity Cabinet** (dynamic archetypes, interactive keyword cloud, cross-domain question specimens, monthly cadence timeline)
  - **2027 Reply Time Capsule** (seal a reply to your future self with countdown tracking, saved locally and optionally synced to Postgres)

---

## 30-Second Quick Start (macOS / Windows / Linux)

### Option A: One-Click Double-Click Launcher (Recommended for Non-Developers)
No terminal commands needed—just double-click the launcher in the project root. It checks Node.js, installs dependencies, builds on first run, picks an available port, and opens the bilingual welcome guide in your browser:
- **macOS**: Double-click `start-mac.command` (right-click -> Open on first run if Gatekeeper prompts)
- **Windows**: Double-click `start-windows.bat`

### Option B: Unified CLI & Environment Doctor
Prerequisites: Node.js `>= 18` (recommended `>= 20`) and Python `>= 3.10` (standard library only—zero `pip install` required).

```bash
# 1. Install dependencies and build
npm install
npm run build

# 2. Run cross-platform environment doctor (Node, Python, build, corpus, AI config & Skill folders)
npm run doctor
# Or directly: node dist/cli.js --doctor

# 3. Start the Workshop (auto-selects a free port and opens your default browser)
npm run cli
# Flags: --port 3000 | --no-open | --welcome | --lang en | --scan | --mcp | --help

# After npm link or publishing, launch anywhere via npx:
npx year-in-ai-letter --welcome
```

> Environment variables are **optional**: skip `.env.local` if you use Zero-Key Skill/MCP or signed-in local CLIs. To enable Neon AI Gateway or Postgres archiving, copy `.env.example` to `.env.local`.

### Cross-Platform Support
- **macOS**: Full read-only scanning across `~/Library/Application Support` & `~/.local/share` plus native `open` browser launch.
- **Windows**: Supports `%APPDATA%` / `%LOCALAPPDATA%` layouts, cross-platform `pathlib` read-only SQLite URIs, `python` / `py -3` auto-detection, and `C:\Users\<name>` privacy path redaction.
- **Linux**: Supports `~/.config` / `~/.local/share` layouts and `xdg-open` browser launch.

---

## Zero-API-Key Setup (Skill & MCP)

### Option 1: Install the Standard Agent Skill (`year-in-ai-letter`)
Use the **Skill / MCP** tab in the Web UI for one-click installation, or run:
```bash
# Preview detected local client directories
bash skill/year-in-ai-letter/install.sh --dry-run

# Install to all detected clients (WorkBuddy / Claude Code / Codex / Cursor / Antigravity / OpenCode)
bash skill/year-in-ai-letter/install.sh
```
You can also download `year-in-ai-letter-skill.zip` from the Web UI or copy ready-made prompts for Doubao / WorkBuddy.

### Option 2: Connect the Built-In MCP Server (JSON-RPC 2.0 over stdio)
Add to your WorkBuddy / Claude Desktop / Cursor MCP configuration (exact paths and live handshake self-test are available in the **Skill / MCP** tab):
```json
{
  "mcpServers": {
    "year-in-ai-letter": {
      "command": "node",
      "args": ["/absolute/path/to/dist/mcp-server.js"]
    }
  }
}
```
Exposed tools: `scan_ai_memories`, `get_memory_context`, `import_external_memory`, `list_letter_templates`, `render_and_save_letter`, and `illustrate_letter`.

---

## Privacy & Security Guarantees

1. **Strictly Read-Only Scanning**: Every SQLite database is opened with `file:<path>?mode=ro` URI mode and indexed/limited queries—never mutating or locking source apps.
2. **Never Bypasses Encryption**: Encrypted or cloud-only apps are transparently listed and supplemented only through explicit user exports in `imports/`.
3. **15 Local Redaction Checks**: Sensitive credentials, PII, and absolute home paths are scrubbed locally before dossier creation or letter writing.
4. **Safe Secret Storage & Git Hygiene**: Custom API keys saved via Settings use `0o600` file permissions and are only returned masked; `.gitignore` strictly excludes `.env*`, `data/`, `reports/`, and `imports/`.

---

## CLI Reference

```bash
# Full read-only local scan -> data/full-corpus.json
npm run extract:full

# Filtered scan by category or source name
python3 scripts/extract_full.py --categories "coding,import"
python3 scripts/extract_full.py --sources "Claude Code,Devin CLI,Official Imports"
python3 scripts/extract_full.py --exclude "T3 Code,ZCode"

# Full Map-Reduce pipeline: scan -> dossier -> letter -> stationery -> archive
npm run review

# Fast English definitive letter reusing existing dossier on vintage kraft stationery
node dist/run-letter.js --skip-extract --reuse-dossier --lang en --template en-kraft

# Render a host-AI-written Markdown letter onto art stationery
node dist/render-cli.js --list-templates
node dist/render-cli.js --input draft.md --template en-parchment --source "Claude Code"

# Start stdio MCP server directly
npm run mcp
```

---

## Changelog & License

- Release history: [CHANGELOG.md](./CHANGELOG.md)
- Released under the [MIT License](./LICENSE).

May every honest question you asked this year return to you as warmth and clarity for the next.
