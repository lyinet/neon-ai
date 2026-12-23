#!/usr/bin/env bash
# year-in-ai-letter Agent Skill 跨客户端安全安装/卸载脚本
# 兼容 macOS 默认 Bash 3.2 与常见 Linux Bash

set -euo pipefail

SKILL_NAME="year-in-ai-letter"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# 自动推断项目根目录（若放在 <app_root>/skill/year-in-ai-letter 下则取上两级）
if [[ -f "${SCRIPT_DIR}/APP_ROOT.txt" ]]; then
  APP_ROOT="$(head -n 1 "${SCRIPT_DIR}/APP_ROOT.txt" | tr -d '\r\n')"
elif [[ -f "${SCRIPT_DIR}/../../scripts/extract_full.py" ]]; then
  APP_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
else
  APP_ROOT="${SCRIPT_DIR}"
fi

# 支持的本机常见 Agent Skill 目录（名称|目录）
KNOWN_TARGETS=(
  "WorkBuddy|${HOME}/.workbuddy/skills"
  "Claude Code|${HOME}/.claude/skills"
  "Codex|${HOME}/.codex/skills"
  "Universal Agents|${HOME}/.agents/skills"
  "Cursor|${HOME}/.cursor/skills"
  "Antigravity|${HOME}/.gemini/antigravity/skills"
  "OpenCode|${HOME}/.opencode/skills"
)

MODE="install"
INSTALL_ALL=0
DRY_RUN=0
CUSTOM_TARGETS=()

usage() {
  cat <<'EOF'
用法: install.sh [选项]

选项:
  --target <dir>   指定安装/卸载的目标 skills 目录（可重复传入）
  --all            安装/卸载到全部 7 个常见客户端目录（即使目录尚未存在也会创建）
  --uninstall      从目标目录安全卸载 year-in-ai-letter（仅删除本 Skill 子目录）
  --dry-run        仅预览将执行的操作，不实际写入或删除文件
  -h, --help       显示本帮助信息

示例:
  bash install.sh --dry-run
  bash install.sh
  bash install.sh --all
  bash install.sh --target ~/.claude/skills
  bash install.sh --uninstall --all
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target)
      if [[ $# -lt 2 || -z "$2" ]]; then
        echo "[错误] --target 需要提供目录路径" >&2
        exit 1
      fi
      CUSTOM_TARGETS+=("$2")
      shift 2
      ;;
    --all)
      INSTALL_ALL=1
      shift
      ;;
    --uninstall)
      MODE="uninstall"
      shift
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "[错误] 未知参数: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

# 确认源 Skill 文件完整
if [[ "${MODE}" == "install" && ! -f "${SCRIPT_DIR}/SKILL.md" ]]; then
  echo "[错误] 未找到 ${SCRIPT_DIR}/SKILL.md，无法安装" >&2
  exit 1
fi

install_one() {
  local label="$1"
  local base_dir="$2"
  local dest="${base_dir}/${SKILL_NAME}"

  if [[ "${DRY_RUN}" -eq 1 ]]; then
    echo "[DRY-RUN] 安装 ${SKILL_NAME} -> ${dest} (${label}) [APP_ROOT=${APP_ROOT}]"
    return 0
  fi

  mkdir -p "${dest}/references"
  cp "${SCRIPT_DIR}/SKILL.md" "${dest}/SKILL.md"
  if [[ -d "${SCRIPT_DIR}/references" ]]; then
    cp -R "${SCRIPT_DIR}/references/." "${dest}/references/"
  fi
  printf '%s\n' "${APP_ROOT}" > "${dest}/APP_ROOT.txt"
  echo "[已安装] ${label}: ${dest}"
}

uninstall_one() {
  local label="$1"
  local base_dir="$2"
  local dest="${base_dir}/${SKILL_NAME}"

  if [[ ! -d "${dest}" ]]; then
    echo "[跳过] ${label}: 未安装 (${dest})"
    return 0
  fi
  # 安全护栏：只允许删除末尾精确为 /year-in-ai-letter 的目录
  if [[ "${dest}" != *"/${SKILL_NAME}" ]]; then
    echo "[安全拦截] 拒绝删除异常路径: ${dest}" >&2
    return 1
  fi
  if [[ "${DRY_RUN}" -eq 1 ]]; then
    echo "[DRY-RUN] 卸载 ${SKILL_NAME} <- ${dest} (${label})"
    return 0
  fi
  rm -rf "${dest}"
  echo "[已卸载] ${label}: ${dest}"
}

run_action() {
  local label="$1"
  local base_dir="$2"
  if [[ "${MODE}" == "uninstall" ]]; then
    uninstall_one "${label}" "${base_dir}"
  else
    install_one "${label}" "${base_dir}"
  fi
}

echo "=== ${SKILL_NAME} Skill 管理脚本 (模式: ${MODE}, dry-run: ${DRY_RUN}) ==="
echo "项目根目录 (APP_ROOT): ${APP_ROOT}"

PROCESSED=0

if [[ ${#CUSTOM_TARGETS[@]} -gt 0 ]]; then
  for raw_dir in "${CUSTOM_TARGETS[@]}"; do
    # 展开开头波浪号
    expanded="${raw_dir/#\~/${HOME}}"
    run_action "自定义目录" "${expanded}"
    PROCESSED=$((PROCESSED + 1))
  done
else
  for entry in "${KNOWN_TARGETS[@]}"; do
    label="${entry%%|*}"
    base_dir="${entry#*|}"
    parent_dir="$(dirname "${base_dir}")"
    if [[ "${INSTALL_ALL}" -eq 1 || -d "${base_dir}" || -d "${parent_dir}" ]]; then
      run_action "${label}" "${base_dir}"
      PROCESSED=$((PROCESSED + 1))
    else
      echo "[未检测到] ${label}: ${parent_dir} 不存在（可用 --all 强制创建）"
    fi
  done
fi

if [[ "${PROCESSED}" -eq 0 ]]; then
  echo "[提示] 未匹配到任何已存在的客户端目录，请使用 --all 或 --target <dir> 指定安装位置。"
else
  echo "完成：共处理 ${PROCESSED} 个目标目录。"
fi
