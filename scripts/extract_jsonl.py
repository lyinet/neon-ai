#!/usr/bin/env python3
"""
JSONL 明文目录、官方导出包(imports/)与加密客户端状态的只读扫描器。
全部采用流式按行读取 + 关键字预过滤 + 单行体积保护，兼顾全量覆盖与极速运行。
"""
import glob
import json
import os
import pathlib
import re
from extract_common import (
    HOME,
    CorpusCollector,
    extract_texts_from_content,
    find_existing_paths,
    get_app_data_dirs,
)
from extract_imports import extract_imports


def parse_user_json_line(line: str, max_json_bytes: int = 2_500_000):
    """安全解析 JSONL 行：允许含图片/长上下文的 user 行（最高 2.5MB）；超大行仅用正则挽救文本片段。"""
    if len(line) <= max_json_bytes:
        try:
            return json.loads(line)
        except Exception:
            return None
    # 超大行（如嵌入 base64 图片）跳过完整反序列化，仅提取有限的纯文本字段与元数据
    texts = []
    for m in re.finditer(r'"type"\s*:\s*"text"\s*,\s*"text"\s*:\s*"((?:\\.|[^"\\]){6,2000})"', line):
        try:
            texts.append(json.loads('"' + m.group(1) + '"'))
        except Exception:
            pass
        if len(texts) >= 4:
            break
    if not texts:
        return None
    cwd_m = re.search(r'"cwd"\s*:\s*"([^"]{1,300})"', line)
    ts_m = re.search(r'"timestamp"\s*:\s*"([^"]{10,40})"', line)
    return {
        "type": "user",
        "cwd": cwd_m.group(1) if cwd_m else None,
        "timestamp": ts_m.group(1) if ts_m else None,
        "message": {"role": "user", "content": [{"type": "text", "text": t} for t in texts]},
    }


def iter_jsonl_files(base: pathlib.Path, pattern: str = "**/*.jsonl", max_files: int = 800):
    """按修改时间倒序返回目录下的 JSONL 文件列表（兼容 Windows 反斜杠路径）。"""
    if not base.exists():
        return []
    files = []
    for p in base.glob(pattern):
        if not p.is_file():
            continue
        s = str(p).replace("\\", "/")
        if "/subagents/" in s or "/Cache/" in s or "/node_modules/" in s:
            continue
        try:
            st = p.stat()
            files.append((p, st.st_mtime, st.st_size))
        except OSError:
            pass
    files.sort(key=lambda x: -x[1])
    return files[:max_files]


def project_from_claude_dir(fp: pathlib.Path):
    """从 Claude/WorkBuddy/Qoder 编码父目录名还原项目名（兼容 macOS/Linux/Windows）。"""
    for part in reversed(fp.parts[:-1]):
        if part.startswith(("-Users-", "Users-", "-home-", "home-")):
            return part if part.startswith("-") else "-" + part
        if re.match(r"^[A-Za-z]--", part):
            return part
    return None


def extract_claude_code(col: CorpusCollector):
    name = "Claude Code"
    files = iter_jsonl_files(HOME / ".claude/projects", max_files=600)
    if not files:
        col.init_source(name, "empty", "未检测到 ~/.claude/projects")
        return
    for fp, mt, _ in files:
        cwd = project_from_claude_dir(fp)
        added = 0
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    if added >= 25:
                        break
                    if '"user"' not in line and '"custom-title"' not in line and '"last-prompt"' not in line:
                        continue
                    obj = parse_user_json_line(line)
                    if not isinstance(obj, dict):
                        continue
                    if isinstance(obj.get("cwd"), str) and obj["cwd"]:
                        cwd = obj["cwd"]
                    ts = obj.get("timestamp") or mt
                    t = obj.get("type")
                    if t == "custom-title":
                        if col.add(name, obj.get("customTitle", ""), cwd, ts, kind="title"):
                            added += 1
                    elif t == "last-prompt":
                        if col.add(name, obj.get("lastPrompt", ""), cwd, ts, kind="prompt"):
                            added += 1
                    elif t == "user":
                        msg = obj.get("message")
                        raw_c = msg.get("content") if isinstance(msg, dict) else obj.get("content")
                        for txt in extract_texts_from_content(raw_c):
                            if col.add(name, txt, cwd, ts, kind="prompt"):
                                added += 1
                                break
        except OSError:
            pass
    col.record_source_meta(name, sessions=len(files), note=f"流式扫描 {len(files)} 个会话 JSONL")


def extract_workbuddy(col: CorpusCollector):
    name = "WorkBuddy"
    files = iter_jsonl_files(HOME / ".workbuddy/projects", max_files=300)
    if not files:
        col.init_source(name, "empty", "未检测到 ~/.workbuddy/projects")
        return
    for fp, mt, _ in files:
        cwd = project_from_claude_dir(fp)
        added = 0
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    if added >= 20:
                        break
                    if '"ai-title"' not in line and '"user"' not in line and '"cwd"' not in line:
                        continue
                    obj = parse_user_json_line(line)
                    if not isinstance(obj, dict):
                        continue
                    if isinstance(obj.get("cwd"), str) and obj["cwd"]:
                        cwd = obj["cwd"]
                    ts = obj.get("timestamp") or mt
                    if obj.get("type") == "ai-title":
                        if col.add(name, obj.get("aiTitle", ""), cwd, ts, kind="title"):
                            added += 1
                    elif obj.get("type") == "message":
                        msg = obj.get("message") if isinstance(obj.get("message"), dict) else {}
                        role = obj.get("role") or msg.get("role")
                        if role == "user":
                            for txt in extract_texts_from_content(obj.get("content") or msg.get("content")):
                                if col.add(name, txt, cwd, ts, kind="prompt"):
                                    added += 1
                                    break
        except OSError:
            pass
    col.record_source_meta(name, sessions=len(files), note=f"扫描 {len(files)} 个会话 JSONL")


def extract_gemini_brain(col: CorpusCollector, name: str, base: pathlib.Path):
    if not base.exists():
        col.init_source(name, "empty", f"未检测到 {base.name}")
        return
    # 每个会话目录优先取 transcript.jsonl，去重 transcript_full.jsonl
    conv_files = {}
    exclude_sid = os.environ.get("REVIEW_EXCLUDE_SESSION_ID", "").strip()
    for fp in base.glob("**/.system_generated/logs/transcript*.jsonl"):
        conv_dir = fp.parent.parent.parent
        if exclude_sid and conv_dir.name == exclude_sid:
            continue
        if conv_dir not in conv_files or fp.name == "transcript.jsonl":
            conv_files[conv_dir] = fp
    for fp in conv_files.values():
        mt = fp.stat().st_mtime
        added = 0
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    if added >= 20:
                        break
                    if '"USER_INPUT"' not in line:
                        continue
                    try:
                        obj = json.loads(line)
                    except Exception:
                        continue
                    if obj.get("type") == "USER_INPUT":
                        ts = obj.get("created_at") or mt
                        for txt in extract_texts_from_content(obj.get("content")):
                            if col.add(name, txt, None, ts, kind="prompt"):
                                added += 1
        except OSError:
            pass
    col.record_source_meta(name, sessions=len(conv_files), note=f"扫描 {len(conv_files)} 个会话 transcript")


def extract_trae_cn(col: CorpusCollector):
    name = "Trae CN"
    mem_files = iter_jsonl_files(HOME / ".trae-cn/memory", max_files=400)
    if not mem_files:
        mem_files = iter_jsonl_files(HOME / ".trae/memory", max_files=400)
    inbox_bases = find_existing_paths(
        get_app_data_dirs(),
        "Trae CN/ModularData/ai-agent/inbox",
        "Trae/ModularData/ai-agent/inbox",
    )
    inbox_files = []
    for ib in inbox_bases:
        inbox_files.extend(iter_jsonl_files(ib, pattern="**/messages.jsonl", max_files=100))
    if not mem_files and not inbox_files:
        col.init_source(name, "empty", "未检测到 Trae CN 记忆或收件箱")
        return
    for fp, mt, _ in mem_files:
        proj = project_from_claude_dir(fp)
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for idx, line in enumerate(fh):
                    if idx > 40:
                        break
                    try:
                        obj = json.loads(line)
                    except Exception:
                        continue
                    ts = obj.get("message_summary_time") or mt
                    if obj.get("intent"):
                        col.add(name, obj["intent"], proj, ts, kind="summary")
                    if obj.get("conclusion"):
                        col.add(name, obj["conclusion"], proj, ts, kind="summary")
                    if obj.get("learned"):
                        col.add(name, str(obj["learned"]), proj, ts, kind="summary")
        except OSError:
            pass
    for fp, mt, _ in inbox_files:
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for idx, line in enumerate(fh):
                    if idx > 60:
                        break
                    if "payload_json" not in line:
                        continue
                    try:
                        obj = json.loads(line)
                        pj = json.loads(obj.get("payload_json", "{}"))
                        data = pj.get("data", {}) if isinstance(pj, dict) else {}
                        ts = obj.get("created_at_ms") or mt
                        if isinstance(data, dict) and data.get("summary"):
                            col.add(name, data["summary"], None, ts, kind="summary")
                    except Exception:
                        continue
        except OSError:
            pass
    col.record_source_meta(name, sessions=len(mem_files) + len(inbox_files), note=f"扫描 {len(mem_files)} 份记忆与 {len(inbox_files)} 份 inbox")


def extract_qoder(col: CorpusCollector, name: str, base: pathlib.Path):
    files = iter_jsonl_files(base, max_files=200)
    if not files:
        col.init_source(name, "empty", f"未检测到 {base}")
        return
    for fp, mt, _ in files:
        cwd = project_from_claude_dir(fp)
        added = 0
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    if added >= 20:
                        break
                    if '"user"' not in line and '"workspace-directories"' not in line:
                        continue
                    obj = parse_user_json_line(line)
                    if not isinstance(obj, dict):
                        continue
                    if obj.get("type") == "workspace-directories" and isinstance(obj.get("directories"), list) and obj["directories"]:
                        cwd = obj["directories"][0]
                    elif obj.get("type") == "user":
                        msg = obj.get("message")
                        raw_c = msg.get("content") if isinstance(msg, dict) else obj.get("content")
                        ts = obj.get("timestamp") or mt
                        for txt in extract_texts_from_content(raw_c):
                            if col.add(name, txt, cwd, ts, kind="prompt"):
                                added += 1
                                break
        except OSError:
            pass
    col.record_source_meta(name, sessions=len(files), note=f"扫描 {len(files)} 个会话 JSONL")


def extract_codex_like(col: CorpusCollector, name: str, base: pathlib.Path):
    files = iter_jsonl_files(base, max_files=200)
    if not files:
        col.init_source(name, "empty", f"未检测到 {base}")
        return
    for fp, mt, _ in files:
        cwd = None
        added = 0
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    if added >= 20:
                        break
                    if '"session_meta"' not in line and '"user"' not in line and '"user_message"' not in line:
                        continue
                    obj = parse_user_json_line(line, max_json_bytes=3_000_000)
                    if not isinstance(obj, dict):
                        continue
                    payload = obj.get("payload")
                    if not isinstance(payload, dict):
                        continue
                    ts = obj.get("timestamp") or payload.get("timestamp") or mt
                    if obj.get("type") == "session_meta" and payload.get("cwd"):
                        cwd = payload["cwd"]
                    elif obj.get("type") == "event_msg" and payload.get("type") == "user_message":
                        if col.add(name, str(payload.get("message", "")), cwd, ts, kind="prompt"):
                            added += 1
                    elif payload.get("role") == "user":
                        for txt in extract_texts_from_content(payload.get("content")):
                            if col.add(name, txt, cwd, ts, kind="prompt"):
                                added += 1
        except OSError:
            pass
    col.record_source_meta(name, sessions=len(files), note=f"扫描 {len(files)} 个会话 rollout JSONL")


def extract_codearts(col: CorpusCollector):
    name = "CodeArts"
    files = iter_jsonl_files(HOME / ".codearts/kernel/sessions", pattern="**/history.jsonl", max_files=200)
    if not files:
        col.init_source(name, "empty", "未检测到 CodeArts sessions")
        return
    for fp, mt, _ in files:
        added = 0
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    if added >= 12:
                        break
                    if '"User"' not in line:
                        continue
                    try:
                        obj = json.loads(line)
                    except Exception:
                        continue
                    if obj.get("role") == "User":
                        ts = obj.get("timestamp") or mt
                        for txt in extract_texts_from_content(obj.get("content")):
                            if col.add(name, txt, None, ts, kind="prompt"):
                                added += 1
        except OSError:
            pass
    col.record_source_meta(name, sessions=len(files), note=f"扫描 {len(files)} 个 history.jsonl")


def extract_pi(col: CorpusCollector):
    name = "Pi"
    files = iter_jsonl_files(HOME / ".pi/agent/sessions", max_files=200)
    if not files:
        col.init_source(name, "empty", "未检测到 Pi sessions")
        return
    for fp, mt, _ in files:
        cwd = None
        added = 0
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    if added >= 20:
                        break
                    if '"session"' not in line and '"user"' not in line:
                        continue
                    obj = parse_user_json_line(line)
                    if not isinstance(obj, dict):
                        continue
                    if obj.get("type") == "session" and obj.get("cwd"):
                        cwd = obj["cwd"]
                    elif obj.get("type") == "message":
                        msg = obj.get("message")
                        if isinstance(msg, dict) and msg.get("role") == "user":
                            ts = obj.get("timestamp") or msg.get("timestamp") or mt
                            for txt in extract_texts_from_content(msg.get("content")):
                                if col.add(name, txt, cwd, ts, kind="prompt"):
                                    added += 1
        except OSError:
            pass
    col.record_source_meta(name, sessions=len(files), note=f"扫描 {len(files)} 个 Pi 会话 JSONL")


def extract_zcode(col: CorpusCollector):
    name = "ZCode"
    files = iter_jsonl_files(HOME / ".zcode/cli/debug", pattern="*.jsonl", max_files=60)
    if not files:
        col.init_source(name, "empty", "未检测到 ZCode debug JSONL")
        return
    for fp, mt, _ in files:
        added = 0
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                # ZCode 单文件可达数百 MB，流式仅读前 18 条请求即可覆盖完整首轮及多轮用户提问
                for idx, line in enumerate(fh):
                    if idx >= 18 or added >= 10:
                        break
                    if len(line) > 6_000_000:
                        continue
                    if '"messages"' not in line:
                        continue
                    try:
                        obj = json.loads(line)
                    except Exception:
                        continue
                    ts = obj.get("completedAt") or obj.get("startedAt") or mt
                    req = obj.get("request")
                    body = req.get("body") if isinstance(req, dict) else None
                    msgs = body.get("messages") if isinstance(body, dict) else None
                    if not isinstance(msgs, list):
                        continue
                    for m in msgs:
                        if isinstance(m, dict) and m.get("role") == "user":
                            for txt in extract_texts_from_content(m.get("content")):
                                if col.add(name, txt, None, ts, kind="prompt"):
                                    added += 1
        except OSError:
            pass
    col.record_source_meta(name, sessions=len(files), note=f"流式抽样 {len(files)} 个 ZCode 调试日志")


def extract_kiro(col: CorpusCollector):
    name = "Kiro"
    files = iter_jsonl_files(HOME / ".kiro/sessions", max_files=100)
    if not files:
        col.init_source(name, "empty", "未检测到 Kiro sessions")
        return
    for fp, mt, _ in files:
        added = 0
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    if added >= 15:
                        break
                    if '"user"' not in line:
                        continue
                    try:
                        obj = json.loads(line)
                    except Exception:
                        continue
                    payload = obj.get("payload")
                    if isinstance(payload, dict) and payload.get("type") == "user":
                        ts = obj.get("timestamp") or mt
                        for txt in extract_texts_from_content(payload.get("content")):
                            if col.add(name, txt, None, ts, kind="prompt"):
                                added += 1
        except OSError:
            pass
    col.record_source_meta(name, sessions=len(files), note=f"扫描 {len(files)} 个 Kiro 会话")


def extract_qwen(col: CorpusCollector):
    name = "Qwen Code"
    files = iter_jsonl_files(HOME / ".qwen/projects", max_files=100)
    if not files:
        col.init_source(name, "empty", "未检测到 Qwen projects")
        return
    for fp, mt, _ in files:
        cwd = project_from_claude_dir(fp)
        added = 0
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    if added >= 15:
                        break
                    if '"user"' not in line:
                        continue
                    try:
                        obj = json.loads(line)
                    except Exception:
                        continue
                    if isinstance(obj.get("cwd"), str) and obj["cwd"]:
                        cwd = obj["cwd"]
                    if obj.get("type") == "user":
                        ts = obj.get("timestamp") or mt
                        msg = obj.get("message")
                        raw = msg.get("parts") or msg.get("content") if isinstance(msg, dict) else obj.get("content")
                        for txt in extract_texts_from_content(raw):
                            if col.add(name, txt, cwd, ts, kind="prompt"):
                                added += 1
        except OSError:
            pass
    col.record_source_meta(name, sessions=len(files), note=f"扫描 {len(files)} 个 Qwen 会话")


def record_encrypted_clients(col: CorpusCollector, source_filter=None):
    """明确记录本机（macOS / Windows / Linux）加密或纯云端无法直读的 AI 客户端状态；若 imports/ 中已有对应导入文件则备注已补全。"""
    encrypted = [
        ("Doubao", ("doubao", "豆包"), "macOS/Windows 桌面端数据库加密或纯云端存储，不尝试绕过，可通过「手动导入」补全"),
        ("DoubaoWork", ("doubaowork", "豆包办公", "workbuddy"), "企业版客户端（macOS/Windows）本地数据加密，无法直读"),
        ("Gemini macOS", ("gemini",), "桌面端 WebView/云端同步存储，无本地明文对话库"),
        ("Hark Web", ("hark",), "浏览器云端应用（跨平台），无本地明文对话库"),
        ("Grok Bot App", ("grok",), "桌面 App（macOS/Windows）本地存储受保护/加密，无法直读"),
    ]
    hints_joined = " ".join(col.imported_hints)
    for cname, keywords, base_note in encrypted:
        if source_filter and not source_filter.should_run(cname, category="encrypted"):
            continue
        matched = any(kw in hints_joined for kw in keywords)
        note = f"{base_note}（已通过手动导入补全）" if matched else base_note
        col.init_source(cname, status="encrypted", note=note, category="encrypted")


def run_all_jsonl_and_extra(col: CorpusCollector, source_filter=None):
    """安全执行全部 JSONL 扫描、官方导入包扫描与加密源记录（支持按源/按类筛选）。"""
    tasks = [
        ("Claude Code", lambda: extract_claude_code(col)),
        ("WorkBuddy", lambda: extract_workbuddy(col)),
        ("Gemini CLI", lambda: extract_gemini_brain(col, "Gemini CLI", HOME / ".gemini/antigravity-cli/brain")),
        ("Antigravity", lambda: extract_gemini_brain(col, "Antigravity", HOME / ".gemini/antigravity/brain")),
        ("Trae CN", lambda: extract_trae_cn(col)),
        ("Qoder", lambda: extract_qoder(col, "Qoder", HOME / ".qoder/projects")),
        ("Qoder CN", lambda: extract_qoder(col, "Qoder CN", HOME / ".qoder-cn/projects")),
        ("Codex", lambda: extract_codex_like(col, "Codex", HOME / ".codex/sessions")),
        ("Phanthy Code", lambda: extract_codex_like(col, "Phanthy Code", HOME / ".phanthy-code/codex-home/sessions")),
        ("CodeArts", lambda: extract_codearts(col)),
        ("Pi", lambda: extract_pi(col)),
        ("ZCode", lambda: extract_zcode(col)),
        ("Kiro", lambda: extract_kiro(col)),
        ("Qwen Code", lambda: extract_qwen(col)),
        ("Official Imports", lambda: extract_imports(col)),
    ]
    for label, fn in tasks:
        if source_filter and not source_filter.should_run(label):
            continue
        try:
            fn()
        except Exception as e:
            col.record_source_meta(label, status="empty", note=f"读取异常已跳过: {type(e).__name__}")

    # 放在最后执行，便于检测 imports/ 中是否已有对应加密源的手动导入补全
    try:
        record_encrypted_clients(col, source_filter=source_filter)
    except Exception:
        pass
