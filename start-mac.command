#!/usr/bin/env bash
# 2026 岁末来信 · 私人手札工坊（macOS 一键双击启动器）
set -euo pipefail

cd "$(dirname "$0")"

echo ""
echo "=========================================================="
echo "   2026 岁末来信 · 私人手札工坊（Year-in-AI Letter）"
echo "=========================================================="
echo ""

# 检查 Node.js 环境
if ! command -v node >/dev/null 2>&1; then
  echo "[提示] 未检测到 Node.js，请先安装 Node.js >= 18："
  echo "       https://nodejs.org/"
  echo ""
  read -r -p "按回车键关闭窗口..."
  exit 1
fi

NODE_VER="$(node -v)"
echo "[环境] Node.js ${NODE_VER}"

# 首次运行自动安装依赖
if [ ! -d "node_modules" ]; then
  echo "[准备] 首次启动，正在安装项目依赖（npm install）..."
  npm install
fi

# 自动构建 TypeScript 产物
if [ ! -f "dist/cli.js" ]; then
  echo "[构建] 正在编译项目（npm run build）..."
  npm run build
fi

echo "[启动] 正在寻找空闲端口并打开浏览器..."
echo "       （如需停止服务，直接关闭本窗口或按 Ctrl+C）"
echo ""

set +e
node dist/cli.js --welcome
EXIT_CODE=$?
set -e

if [ "${EXIT_CODE}" -ne 0 ]; then
  echo ""
  echo "[异常] 服务启动失败（退出码：${EXIT_CODE}）。"
  echo "       可运行 npm run doctor 检查本机环境状态。"
  read -r -p "按回车键关闭窗口..."
  exit "${EXIT_CODE}"
fi
