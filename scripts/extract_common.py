#!/usr/bin/env python3
"""
公共模块：强力本地脱敏、系统壳子剥离、时间与项目名归一化、语料去重汇总容器。
"""
import collections
import datetime
import hashlib
import os
import pathlib
import re

HOME = pathlib.Path.home()
USER_NAME = HOME.name.lower() if HOME.name else ""
APP_DIR = pathlib.Path(__file__).resolve().parent.parent
OUT_PATH = APP_DIR / "data" / "full-corpus.json"
IMPORTS_DIR = APP_DIR / "imports"


def _dedupe_paths(paths: list[pathlib.Path]) -> list[pathlib.Path]:
    """按规范化字符串去重路径列表，保持原始优先级顺序。"""
    out = []
    seen = set()
    for p in paths:
        key = str(p)
        if key not in seen:
            seen.add(key)
            out.append(p)
    return out


def get_app_data_dirs() -> list[pathlib.Path]:
    """跨平台返回桌面应用数据根目录（macOS Application Support / Windows AppData / Linux XDG）。"""
    dirs: list[pathlib.Path] = [
        HOME / "Library" / "Application Support",
    ]
    for env_key in ("APPDATA", "LOCALAPPDATA", "XDG_CONFIG_HOME", "XDG_DATA_HOME"):
        val = os.environ.get(env_key, "").strip()
        if val:
            dirs.append(pathlib.Path(val))
    dirs.extend([
        HOME / "AppData" / "Roaming",
        HOME / "AppData" / "Local",
        HOME / ".config",
        HOME / ".local" / "share",
    ])
    return _dedupe_paths(dirs)


def get_local_share_dirs() -> list[pathlib.Path]:
    """跨平台返回 CLI 数据共享根目录（~/.local/share + Windows LocalAppData/AppData）。"""
    dirs: list[pathlib.Path] = [HOME / ".local" / "share"]
    for env_key in ("XDG_DATA_HOME", "LOCALAPPDATA", "APPDATA"):
        val = os.environ.get(env_key, "").strip()
        if val:
            dirs.append(pathlib.Path(val))
    dirs.extend([
        HOME / "AppData" / "Local",
        HOME / "AppData" / "Roaming",
    ])
    return _dedupe_paths(dirs)


def find_existing_paths(base_dirs: list[pathlib.Path], *rel_paths: str) -> list[pathlib.Path]:
    """在多个跨平台候选根目录下查找真实存在的子路径（按优先级去重）。"""
    found: list[pathlib.Path] = []
    seen = set()
    for base in base_dirs:
        for rel in rel_paths:
            cand = base / rel
            try:
                if cand.exists():
                    key = str(cand.resolve())
                    if key not in seen:
                        seen.add(key)
                        found.append(cand)
            except OSError:
                pass
    return found

# 数据源通用分类映射（coding / chat / import / encrypted）
SOURCE_CATEGORIES = {
    "Claude Code": "coding",
    "Devin CLI": "coding",
    "OpenCode": "coding",
    "Codex": "coding",
    "Phanthy Code": "coding",
    "Cursor": "coding",
    "Qoder": "coding",
    "Qoder CN": "coding",
    "ZCode": "coding",
    "CodeArts": "coding",
    "Pi": "coding",
    "Kiro": "coding",
    "Qwen Code": "coding",
    "MimoCode": "coding",
    "DeepSeek Harness": "coding",
    "T3 Code": "coding",
    "Trae CN": "coding",
    "WorkBuddy": "coding",
    "Grok CLI": "chat",
    "Gemini CLI": "chat",
    "Antigravity": "chat",
    "OpenBot": "chat",
    "LobeHub": "chat",
    "Official Imports": "import",
    "Doubao": "encrypted",
    "DoubaoWork": "encrypted",
    "Gemini macOS": "encrypted",
    "Hark Web": "encrypted",
    "Grok Bot App": "encrypted",
}


def get_source_category(name: str, default: str = "coding") -> str:
    """获取数据源所属通用分类。"""
    if name in SOURCE_CATEGORIES:
        return SOURCE_CATEGORIES[name]
    low = name.lower()
    if low.startswith("import"):
        return "import"
    return default


class SourceFilter:
    """按数据源名称与分类进行大小写不敏感的扫描筛选。"""

    def __init__(self, include_sources=None, exclude_sources=None, categories=None):
        self.include_sources = {s.strip().lower() for s in (include_sources or []) if s.strip()}
        self.exclude_sources = {s.strip().lower() for s in (exclude_sources or []) if s.strip()}
        self.categories = {c.strip().lower() for c in (categories or []) if c.strip()}

    def is_active(self) -> bool:
        return bool(self.include_sources or self.exclude_sources or self.categories)

    def should_run(self, name: str, category: str | None = None) -> bool:
        cat = (category or get_source_category(name)).lower()
        low = name.lower()
        if self.categories and cat not in self.categories:
            return False
        if self.include_sources and low not in self.include_sources:
            return False
        if self.exclude_sources and low in self.exclude_sources:
            return False
        return True

# 支持通过环境变量覆盖目标年份与保留上限，便于跨机器/跨年份通用
TARGET_YEAR = int(os.environ.get("REVIEW_YEAR", datetime.date.today().year))
MAX_TEXT_LEN = int(os.environ.get("CORPUS_MAX_TEXT_LEN", "420"))
MAX_PROJECTS = int(os.environ.get("CORPUS_MAX_PROJECTS", "80"))
MAX_PER_PROJECT = int(os.environ.get("CORPUS_MAX_PER_PROJECT", "80"))
MAX_PER_MONTH = int(os.environ.get("CORPUS_MAX_PER_MONTH", "600"))

# 强力本地脱敏正则（支持中英文全半角冒号、手机号、无前缀账号密码、连接串、JWT 与常见凭证）
REDACT_PATTERNS = [
    # 数据库与服务连接串中的凭证（如 postgres://user:pass@host）
    (re.compile(r"(?i)\b((?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|amqp|ftp|sftp)://[^/\s:@]+:)[^@\s/]+(@)"), r"\1[REDACTED]\2"),
    # JWT Token
    (re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b"), "[REDACTED_JWT]"),
    # 常见云/AI/代码托管 API Key 与密钥前缀
    (re.compile(r"\b(sk|pk|nt_live|nt_test|ghp|gho|ghu|ghs|glpat|xox[baprs]|AIza|AKIA|hf_|npm_|pypi-)[-_A-Za-z0-9]{10,}\b"), "[REDACTED_KEY]"),
    # Bearer Token
    (re.compile(r"(?i)(bearer\s+)[A-Za-z0-9\-._~+/]+=*"), r"\1[REDACTED_TOKEN]"),
    # sshpass -p <pwd> 与常见 CLI 密码参数
    (re.compile(r"(?i)(sshpass\s+-p\s+)['\"]?[^\s'\"]+['\"]?"), r"\1[REDACTED]"),
    # 显式关键字 + 冒号/等号/中文“是/为” 后的凭证
    (re.compile(r"(?i)(api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|token|secret|password|passwd|pass|pwd|密码|口令|密钥)\s*(?:[:=：]|是|为)\s*['\"]?[^\s'\",;，。；]{4,}['\"]?"), r"\1=[REDACTED]"),
    # 显式密码关键字 + 空格后的明文密码
    (re.compile(r"(?i)(password|passwd|pass|pwd|密码|口令|密钥)\s+['\"]?[A-Za-z0-9!@#$%^&*._\-]{5,}['\"]?"), r"\1 [REDACTED]"),
    # 无 password 前缀的服务器账号 + 紧跟的高熵密码（如 ubuntu/root/admin <8+位含字母数字密码>）
    (re.compile(r"(?i)\b(ubuntu|root|admin|administrator|centos|debian|ec2-user)\s*[:/：]?\s+(?=[A-Za-z0-9!@#$%^&*._\-]*\d)(?=[A-Za-z0-9!@#$%^&*._\-]*[A-Za-z])[A-Za-z0-9!@#$%^&*._\-]{8,}"), r"\1 [REDACTED_PWD]"),
    (re.compile(r"(?i)\b(ubuntu|root|admin|administrator)\s*/\s*(?=[A-Za-z0-9!@#$%^&*._\-]*\d)(?=[A-Za-z0-9!@#$%^&*._\-]*[A-Za-z])[A-Za-z0-9!@#$%^&*._\-]{8,}"), r"\1/[REDACTED_PWD]"),
    # URL 查询参数中的敏感字段
    (re.compile(r"(?i)([?&](?:token|key|api_key|secret|password|auth)=)[^&\s]+"), r"\1[REDACTED]"),
    # 邮箱地址
    (re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), "[EMAIL]"),
    # 中国大陆 11 位手机号
    (re.compile(r"(?<!\d)1[3-9]\d{9}(?!\d)"), "[PHONE]"),
    # IPv4（含可选端口）
    (re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{2,5})?\b"), "[IP]"),
    # 32 位及以上长十六进制串
    (re.compile(r"\b[0-9a-fA-F]{32,}\b"), "[HEX]"),
    # 本机绝对主目录与临时目录路径（跨 macOS / Linux / Windows）
    (re.compile(r"/(?:Users|home)/[^/\s'\"]+"), "~"),
    (re.compile(r"(?i)\b[A-Za-z]:(?:\\|/)Users(?:\\|/)[^\\/\s'\"]+"), "~"),
    (re.compile(r"/var/folders/[^\s'\"]+"), "[TMP_PATH]"),
    (re.compile(r"(?i)~(?:\\|/)AppData(?:\\|/)Local(?:\\|/)Temp(?:\\|/)[^\s'\"]+"), "[TMP_PATH]"),
    (re.compile(r"\s+"), " "),
]

# 系统注入块剥离正则
BLOCK_STRIP_PATTERNS = [
    re.compile(r"<system-reminder[^>]*>.*?</system-reminder>", re.S | re.I),
    re.compile(r"<environment_context[^>]*>.*?</environment_context>", re.S | re.I),
    re.compile(r"<ADDITIONAL_METADATA[^>]*>.*?</ADDITIONAL_METADATA>", re.S | re.I),
    re.compile(r"<USER_SETTINGS_CHANGE[^>]*>.*?</USER_SETTINGS_CHANGE>", re.S | re.I),
    re.compile(r"<openbot-developer-instructions[^>]*>.*?</openbot-developer-instructions>", re.S | re.I),
    re.compile(r"<session_context[^>]*>.*?</session_context>", re.S | re.I),
    re.compile(r"\[Image source:[^\]]*\]", re.I),
]

# 噪音前缀过滤（系统提示、工具结果、代码片段、自动化调度提示）
NOISE_PREFIXES = (
    "<", "{", "[", "```", "---", "###", "## ", "# ", "SYSTEM", "You are ",
    "IMPORTANT:", "Note:", "Here is ", "The following ", "Context:", "Error:", "Traceback",
    "diff --git", "commit ", "import ", "export ", "const ", "function ", "class ", "def ",
    "checkpoint-writer:", "Continue this OpenBot", "You have one assignment",
    "Greet me briefly", "Conversation context carried over", "New session -",
    "Deleted thread", "Target session:", "Current Todo List", "SYSTEM REMINDER",
    "用户向助手发送问候", "Please analyze this codebase and create a CLAUDE.md",
)

TRIVIAL_TEXTS = {
    "你好", "你好！", "hi", "hello", "hey", "ok", "好的", "继续", "开始", "谢谢", "测试", "test", "1", "?", "？",
}

IGNORE_PROJECTS = {
    "", "/", "~", "Users", "home", "tmp", "var", "private", "folders", "T",
    "Desktop", "Downloads", "Documents", "projects", "repos", "repo", "code", "dev",
    "work", "workspaces", "workspace", "orca", "agent", "agents", "brain", "sessions",
    "chats", "Default-Workspace", "WorkBuddy", "PhanthyWork", "Qoder", "Trae-CN",
    "Trae CN", "OpenBot", "Agents", "integrate", "worktrees", ".claude", ".worktrees",
    ".mirasim", "assistants", "temp", "1", "Volumes", "ModularData", "release-stable",
    "data", "namespaces", "Open Design", "Application Support", "Library", "dsh",
    "global", "unknown", "server", "prompt", "bots", "app", "src", "web", "frontend",
    "backend", "page", "pages", "dialogues", "AppData", "Roaming", "Local", "Program Files",
}
if HOME.name:
    IGNORE_PROJECTS.add(HOME.name)

# 通用工程分支/迭代/变体后缀，用于跨机器无硬编码地归并同一项目的碎片目录
COMMON_VARIANT_SUFFIX_RE = re.compile(
    r"[-_](?:p\d+|v\d+[a-z0-9]*|wave\d+|pr\d+|rf\d*|perf|copy|seam\d*|dev|prod|staging|test|tmp|wt|worktree|lite|cn|fix|feat|draft|backup|bak|new|old|audit[-_]?v?\d*)$",
    re.I,
)


def unwrap_user_text(raw: str) -> str:
    """剥离 <USER_REQUEST>、<user_query> 与常见系统注入块，保留真实用户文本。"""
    s = raw.strip()
    if not s:
        return ""
    for tag in ("USER_REQUEST", "user_query"):
        m = re.search(rf"<{tag}[^>]*>\s*(.*?)\s*</{tag}>", s, flags=re.S | re.I)
        if m:
            s = m.group(1).strip()
            break
    # 剥离剩余系统块
    for pat in BLOCK_STRIP_PATTERNS:
        s = pat.sub(" ", s)
    # 通用提取形如 "<username>'s own words (...):\n实际内容" 的正文，不硬编码特定用户名
    m_own = re.match(r"^[A-Za-z0-9._-]+'s own words\s*\([^)]*\)\s*:\s*(.+)$", s, flags=re.S)
    if m_own:
        s = m_own.group(1).strip()
    return s.strip()


def sanitize(text, max_len: int = MAX_TEXT_LEN) -> str:
    """清洗并脱敏单条文本，过滤系统提示/代码噪音/过短寒暄。"""
    if not text or not isinstance(text, str):
        return ""
    s = unwrap_user_text(text)
    if not s:
        return ""
    for pat, repl in REDACT_PATTERNS:
        s = pat.sub(repl, s)
    s = s.strip()
    if not s or len(s) < 5:
        return ""
    # 非中文过短碎片（如 "ok pls"、"ls -la"）噪声较高，直接过滤
    has_cjk = any("\u4e00" <= ch <= "\u9fff" for ch in s)
    if not has_cjk and len(s) < 10:
        return ""
    if s.lower() in TRIVIAL_TEXTS:
        return ""
    if any(s.startswith(p) for p in NOISE_PREFIXES):
        return ""
    # 过滤纯路径或纯符号噪音
    alpha_or_cjk = sum(1 for ch in s if ch.isalnum() or "\u4e00" <= ch <= "\u9fff")
    if alpha_or_cjk / max(len(s), 1) < 0.42:
        return ""
    if len(s) > max_len:
        s = s[:max_len].rstrip() + "…"
    return s


def extract_texts_from_content(content) -> list[str]:
    """从 string / list / dict 形式的 content 中分别抽取有效片段（避免系统块污染整个列表）。"""
    out = []
    if isinstance(content, str):
        if content.strip():
            out.append(content)
    elif isinstance(content, list):
        for item in content:
            if isinstance(item, str) and item.strip():
                out.append(item)
            elif isinstance(item, dict):
                itype = item.get("type", "")
                if itype in ("tool_result", "tool_use", "image", "image_url", "thinking"):
                    continue
                t = item.get("text") or item.get("content")
                if isinstance(t, str) and t.strip():
                    out.append(t)
    elif isinstance(content, dict):
        # 兼容 CodeArts SinglePart.Text.text 等嵌套结构
        if "SinglePart" in content and isinstance(content["SinglePart"], dict):
            txt = content["SinglePart"].get("Text", {}).get("text")
            if isinstance(txt, str) and txt.strip():
                out.append(txt)
        elif "MultiPart" in content and isinstance(content["MultiPart"], list):
            for p in content["MultiPart"]:
                if isinstance(p, dict) and isinstance(p.get("Text"), dict):
                    t = p["Text"].get("text")
                    if isinstance(t, str) and t.strip():
                        out.append(t)
        else:
            t = content.get("text") or content.get("content")
            if isinstance(t, str) and t.strip():
                out.append(t)
    return out


def normalize_project(path_str) -> str | None:
    """将工作目录路径或编码目录名归一化为干净的真实项目名（兼容 macOS/Linux/Windows），过滤 UUID 与临时目录。"""
    if not path_str or not isinstance(path_str, str):
        return None
    s = path_str.strip().replace("\\", "/").rstrip("/")
    if not s:
        return None
    # 处理 Claude/Qoder/Trae 编码目录名（macOS -Users- / Linux -home- / Windows C--Users- 或 D--...）
    if s.startswith(("-Users-", "--Users-", "-home-", "--home-", "Users-", "home-")) or re.match(r"^[A-Za-z]--", s):
        cleaned = re.sub(r"^[A-Za-z]--", "", s).strip("-")
        m = re.search(
            r"(?:projects|repos|code|dev|src|WorkBuddy|Documents|Desktop|Downloads|workspaces|workspace|work)-(.*)",
            cleaned,
            re.I,
        )
        if m:
            seg = m.group(1)
            seg = re.split(r"--(?:claude|worktrees|p\d+)(?:-|$)", seg)[0].strip("-")
            if seg:
                s = seg
        else:
            # 通用剥离 Users-<username>- / home-<username>- 前缀（如 C--Users-alice-my-app）
            stripped = re.sub(r"^(?:Users|home)-[^-]+-+", "", cleaned, flags=re.I).strip("-")
            if not stripped or "assistant" in stripped.lower():
                return None
            # 若仍含双连字符编码层级，取最后有意义段
            segs = [x.strip("-") for x in stripped.split("--") if x.strip("-")]
            segs = [x for x in segs if not re.match(r"^(?:p\d+|v\d+|claude|worktrees|wt)$", x, re.I)]
            if not segs:
                return None
            s = segs[-1]
    # 处理 worktree 路径（优先取 .claude/worktrees 之前的项目名）
    if "/.claude/worktrees/" in s:
        s = s.split("/.claude/worktrees/")[0]
    # 剥离跨平台用户主目录前缀（防止非本机用户名如 C:/Users/alice 被误判为项目名）
    s = re.sub(r"^(?:[A-Za-z]:)?/(?:Users|home)/[^/]+(?=/|$)", "", s, flags=re.I)
    parts = [x for x in s.split("/") if x]
    for cand in reversed(parts):
        # 跳过 Windows 盘符（如 C: / D:）
        if re.match(r"^[A-Za-z]:$", cand):
            continue
        # 处理 .wt-xxx 命名
        if cand.startswith(".wt-"):
            cand = cand[4:]
        # 跳过点前缀隐藏工具目录（如 .orca / .cache）与单字符泛化目录名
        if cand.startswith(".") or len(cand) <= 1:
            continue
        # 剥离目录名末尾随机十六进制哈希后缀（如 social-a7aa01f54c86 -> social）
        cand_clean = re.sub(r"[-_][0-9a-f]{8,}$", "", cand, flags=re.I)
        if len(cand_clean) >= 2:
            cand = cand_clean
        if cand in IGNORE_PROJECTS or cand.lower() in {x.lower() for x in IGNORE_PROJECTS}:
            continue
        if cand.startswith(("agent-", "openbot-", "sess_", "automation-", "temp-", "Trae-CN-temp-", "wt-", "run-")):
            continue
        if re.match(r"^[a-z]{1,2}\d{1,2}$", cand, re.I):
            continue
        if re.match(r"^\d{4}-\d{2}-\d{2}", cand):
            continue
        if re.match(r"^[0-9a-f\-]{8,}$", cand, re.I):
            continue
        if re.match(r"^[a-z0-9]{16,}$", cand, re.I):
            continue
        if len(cand) > 48:
            continue
        return cand
    return None


def project_stem(name: str) -> str:
    """通用项目归并词干：剥离常见迭代/分支/环境后缀（无任何特定项目硬编码）。"""
    s = name.lower()
    # 允许剥离最多两层常见后缀（如 proj-v3-fix -> proj）
    for _ in range(2):
        ns = COMMON_VARIANT_SUFFIX_RE.sub("", s)
        if ns == s or len(ns) < 3:
            break
        s = ns
    s = re.sub(r"[-_]crm$", "", s)
    return s.strip("-_")


def build_project_alias_map(proj_counts: dict[str, int]) -> dict[str, str]:
    """根据通用词干聚类生成项目名归并映射，减少同一项目的 worktree/版本碎片。"""
    groups = collections.defaultdict(list)
    for pname in proj_counts:
        stem = project_stem(pname)
        groups[stem].append(pname)

    alias = {}
    for stem, members in groups.items():
        if len(members) == 1:
            alias[members[0]] = members[0]
            continue
        # 优先选择不带迭代/分支后缀的正式名称，其次按频次高且更简洁代表名
        best = sorted(
            members,
            key=lambda m: (
                0 if not COMMON_VARIANT_SUFFIX_RE.search(m) else 1,
                0 if m.lower() == stem else 1,
                -proj_counts[m],
                len(m),
            ),
        )[0]
        # 若 stem 太短（<4），仅当完全相等或明确带分隔符变体时才合并，防止误伤
        if len(stem) < 4:
            for m in members:
                alias[m] = m
        else:
            for m in members:
                alias[m] = best
    return alias


def ts_to_date(ts) -> str | None:
    """将秒/毫秒/微秒时间戳或 ISO 日期字符串统一转为 YYYY-MM-DD。"""
    if ts is None:
        return None
    try:
        if isinstance(ts, (int, float)):
            v = float(ts)
            if v > 1e14:
                v /= 1e6
            elif v > 1e11:
                v /= 1e3
            if 1_577_836_800 < v < 2_000_000_000:
                return datetime.datetime.fromtimestamp(v).strftime("%Y-%m-%d")
        if isinstance(ts, str):
            s = ts.strip()
            if s.isdigit():
                return ts_to_date(int(s))
            m = re.match(r"(\d{4}-\d{2}-\d{2})", s)
            if m:
                return m.group(1)
    except Exception:
        pass
    return None


class CorpusCollector:
    """全盘语料收集与去重汇总器，严格按 data/full-corpus.json 契约输出。"""

    def __init__(self):
        self.sources = {}
        self.seen_global = set()
        self.items = []  # [{"date": str, "project": str, "text": str, "kind": str}]
        self.imported_hints = set()  # 记录手动导入文件的来源关键词（小写），用于标注加密源已补全

    def init_source(self, name: str, status: str = "empty", note: str = "", category: str | None = None):
        self.sources[name] = {
            "name": name,
            "category": category or get_source_category(name),
            "status": status,
            "sessions": 0,
            "items": 0,
            "minDate": None,
            "maxDate": None,
            "note": note,
        }

    def record_source_meta(
        self,
        name: str,
        sessions: int = 0,
        status: str | None = None,
        note: str | None = None,
        category: str | None = None,
    ):
        if name not in self.sources:
            self.init_source(name, category=category)
        src = self.sources[name]
        if category:
            src["category"] = category
        src["sessions"] += sessions
        if status:
            src["status"] = status
        if note is not None:
            src["note"] = note

    def add(self, source: str, raw_text: str, project=None, date_str=None, kind: str = "prompt") -> bool:
        """脱敏、去重并录入一条有效语料；返回是否成功录入。"""
        if source not in self.sources:
            self.init_source(source)
        clean = sanitize(raw_text, max_len=MAX_TEXT_LEN)
        if not clean:
            return False
        # 基于完整归一化文本去重（避免仅按前 90 字符误删同模板开头的不同提问）
        norm_full = re.sub(r"\W+", "", clean.lower())
        if len(norm_full) < 4:
            return False
        key = norm_full if len(norm_full) <= 160 else hashlib.sha1(norm_full.encode("utf-8")).hexdigest()
        if key in self.seen_global:
            return False
        self.seen_global.add(key)

        d = ts_to_date(date_str) if date_str else None
        # 动态限定合理日期窗口（目标年份前一年至当年底），避免异常时间戳污染
        min_valid = f"{TARGET_YEAR - 1}-01-01"
        max_valid = f"{TARGET_YEAR}-12-31"
        if d and (d < min_valid or d > max_valid):
            d = None
        proj = normalize_project(project) if project else None

        src = self.sources[source]
        src["items"] += 1
        src["status"] = "extracted"
        if d:
            if not src["minDate"] or d < src["minDate"]:
                src["minDate"] = d
            if not src["maxDate"] or d > src["maxDate"]:
                src["maxDate"] = d

        self.items.append({
            "date": d or f"{TARGET_YEAR}-01-01",
            "hasDate": bool(d),
            "project": proj or "未归类/日常提问",
            "isRealProject": bool(proj),
            "text": clean,
            "kind": kind if kind in ("prompt", "title", "summary") else "prompt",
        })
        return True

    def build_output(self) -> dict:
        """按输出契约汇总归并后的 projects（最多 MAX_PROJECTS 个、每项最多 MAX_PER_PROJECT 条）与 byMonth。"""
        dated = [it["date"] for it in self.items if it["hasDate"]]
        min_date = min(dated) if dated else f"{TARGET_YEAR}-01-01"
        max_date = max(dated) if dated else f"{TARGET_YEAR}-12-31"

        # 通用项目名碎片归并（不含任何硬编码项目名）
        raw_counts = collections.Counter(it["project"] for it in self.items if it["isRealProject"])
        alias_map = build_project_alias_map(raw_counts)

        # 1. 按归并后的真实项目聚合
        proj_map = collections.defaultdict(list)
        for it in self.items:
            if it["isRealProject"]:
                canon = alias_map.get(it["project"], it["project"])
                proj_map[canon].append(it)

        sorted_projs = sorted(proj_map.items(), key=lambda kv: (-len(kv[1]), kv[0]))
        projects_out = []
        for pname, pitems in sorted_projs[:MAX_PROJECTS]:
            pitems_sorted = sorted(pitems, key=lambda x: x["date"])
            if len(pitems_sorted) > MAX_PER_PROJECT:
                step = len(pitems_sorted) / float(MAX_PER_PROJECT)
                picked = [pitems_sorted[int(i * step)] for i in range(MAX_PER_PROJECT)]
            else:
                picked = pitems_sorted
            pdates = [x["date"] for x in pitems_sorted if x["hasDate"]]
            projects_out.append({
                "project": pname,
                "itemCount": len(pitems_sorted),
                "dateRange": {
                    "min": min(pdates) if pdates else min_date,
                    "max": max(pdates) if pdates else max_date,
                },
                "items": [
                    {"date": x["date"], "text": x["text"], "kind": x["kind"]}
                    for x in picked
                ],
            })

        # 2. 按月份聚合（每自然月最多 MAX_PER_MONTH 条，均匀保留覆盖月初到月末）
        month_map = collections.defaultdict(list)
        for it in self.items:
            ym = it["date"][:7]
            month_map[ym].append(it)

        by_month = {}
        for ym in sorted(month_map.keys()):
            mitems = sorted(month_map[ym], key=lambda x: (x["date"], x["project"]))
            if len(mitems) > MAX_PER_MONTH:
                step = len(mitems) / float(MAX_PER_MONTH)
                picked = [mitems[int(i * step)] for i in range(MAX_PER_MONTH)]
            else:
                picked = mitems
            by_month[ym] = [
                {
                    "date": x["date"],
                    "project": alias_map.get(x["project"], x["project"]) if x["isRealProject"] else x["project"],
                    "text": x["text"],
                    "kind": x["kind"],
                }
                for x in picked
            ]

        sources_list = sorted(self.sources.values(), key=lambda s: (-s["items"], s["name"]))
        extracted_cnt = sum(1 for s in sources_list if s["status"] == "extracted")

        return {
            "generatedAt": datetime.datetime.now().isoformat(timespec="seconds"),
            "year": TARGET_YEAR,
            "dateRange": {"min": min_date, "max": max_date},
            "sourcesScanned": sources_list,
            "totalSourcesExtracted": extracted_cnt,
            "totalProjects": len(proj_map),
            "totalItems": len(self.items),
            "projects": projects_out,
            "byMonth": by_month,
        }
