#!/usr/bin/env bash
# Year-in-AI Letter 一键安装与启动脚本（macOS / Linux）
# 用法：curl -fsSL https://raw.githubusercontent.com/lyinet/neon-ai/main/install.sh | bash
set -euo pipefail

REPO_URL="${YEAR_LETTER_REPO:-https://github.com/lyinet/neon-ai}"
INSTALL_DIR="${YEAR_LETTER_HOME:-$HOME/.year-in-ai-letter}"
BRANCH="main"
NO_START=0

print_help() {
  cat <<'EOF'
Year-in-AI Letter · One-Line Installer (macOS / Linux)

Usage:
  curl -fsSL https://raw.githubusercontent.com/lyinet/neon-ai/main/install.sh | bash
  bash install.sh [options]

Options:
  --dir <path>      Custom install directory (default: ~/.year-in-ai-letter)
  --branch <name>   Git branch to install (default: main)
  --no-start        Install only, do not launch the web workshop
  -h, --help        Show this help message
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --dir)
      INSTALL_DIR="${2:-$INSTALL_DIR}"
      shift 2
      ;;
    --branch)
      BRANCH="${2:-$BRANCH}"
      shift 2
      ;;
    --no-start)
      NO_START=1
      shift
      ;;
    -h|--help)
      print_help
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      print_help
      exit 1
      ;;
  esac
done

echo ""
echo "=========================================================="
echo "  Year-in-AI Letter · 2026 Private Stationery Workshop"
echo "  One-Line Installer for macOS & Linux"
echo "=========================================================="
echo ""

# 检查 Node.js >= 18
if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js (>= 18) is required but not found."
  echo "  - macOS (Homebrew): brew install node"
  echo "  - Download LTS:     https://nodejs.org/"
  exit 1
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "[ERROR] Node.js >= 18 is required (detected: $(node -v))."
  echo "  Please upgrade from https://nodejs.org/ and re-run."
  exit 1
fi
echo "[OK] Node.js $(node -v)"

# 温和检测 Python 3（仅用于本机全盘记忆扫描，不阻塞安装）
if command -v python3 >/dev/null 2>&1; then
  echo "[OK] $(python3 --version 2>&1)"
else
  echo "[WARN] python3 not found. Web UI & Skill/MCP still work; install Python 3.10+ for local memory scanning."
fi

# 下载或更新源码（无 git 时自动回退下载 GitHub 压缩包）
if [ -d "$INSTALL_DIR/.git" ] && command -v git >/dev/null 2>&1; then
  echo "[INFO] Updating existing installation in $INSTALL_DIR ..."
  git -C "$INSTALL_DIR" fetch --depth 1 origin "$BRANCH"
  git -C "$INSTALL_DIR" checkout -q "$BRANCH" 2>/dev/null || true
  git -C "$INSTALL_DIR" pull --ff-only origin "$BRANCH"
elif command -v git >/dev/null 2>&1 && [ ! -e "$INSTALL_DIR" ]; then
  echo "[INFO] Cloning repository to $INSTALL_DIR ..."
  git clone --depth 1 --branch "$BRANCH" "$REPO_URL.git" "$INSTALL_DIR"
else
  echo "[INFO] Downloading release archive (no git clone needed) ..."
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "$TMP_DIR"' EXIT
  ARCHIVE_URL="$REPO_URL/archive/refs/heads/$BRANCH.tar.gz"
  curl -fsSL "$ARCHIVE_URL" -o "$TMP_DIR/source.tar.gz"
  mkdir -p "$TMP_DIR/extract"
  tar -xzf "$TMP_DIR/source.tar.gz" -C "$TMP_DIR/extract" --strip-components=1
  mkdir -p "$INSTALL_DIR"
  # 保留用户可能已有的本地数据目录与配置
  for item in "$TMP_DIR/extract"/* "$TMP_DIR/extract"/.[!.]*; do
    [ -e "$item" ] || continue
    base="$(basename "$item")"
    case "$base" in
      .|..|data|reports|imports|.env|.env.local|node_modules) continue ;;
    esac
    cp -Rf "$item" "$INSTALL_DIR/"
  done
fi

cd "$INSTALL_DIR"

echo "[INFO] Installing dependencies ..."
npm install --no-audit --no-fund

echo "[INFO] Building TypeScript bundle ..."
npm run build
chmod +x "$INSTALL_DIR/dist/cli.js" "$INSTALL_DIR/dist/mcp-server.js" "$INSTALL_DIR/start-mac.command" 2>/dev/null || true

# 安装全局快捷命令 ~/.local/bin/year-letter
BIN_DIR="$HOME/.local/bin"
mkdir -p "$BIN_DIR"
cat > "$BIN_DIR/year-letter" <<EOF
#!/usr/bin/env bash
exec node "$INSTALL_DIR/dist/cli.js" "\$@"
EOF
chmod +x "$BIN_DIR/year-letter"

echo ""
echo "[DONE] Installed cleanly at: $INSTALL_DIR"
echo "       Shortcut command:     $BIN_DIR/year-letter"

case ":${PATH}:" in
  *":$BIN_DIR:"*) ;;
  *)
    echo ""
    echo "[TIP] Add ~/.local/bin to your PATH to run 'year-letter' anywhere:"
    echo "      export PATH=\"\$HOME/.local/bin:\$PATH\""
    ;;
esac

if [ "$NO_START" -eq 1 ]; then
  echo ""
  echo "Run anytime with: node \"$INSTALL_DIR/dist/cli.js\" --welcome"
  exit 0
fi

echo ""
echo "[LAUNCH] Starting Year-in-AI Letter Workshop ..."
exec node "$INSTALL_DIR/dist/cli.js" --welcome
