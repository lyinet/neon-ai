#!/usr/bin/env python3
"""
年度回顾行为扫描器（只读、本地、无上限截断）。

汇总本机各 AI 客户端的用户提问、助手回复、工具动作、会话、项目、月度与时段分布，
并为「本地口径」token 回退收集可读的 usage 字段。扫描不保留对话正文；标题只保留
脱敏截短后的片段。所有路径从 HOME / XDG 目录推导，不硬编码用户目录。
输出 data/recap-activity.json，由 recap/generate.mjs 合并进 stats.json。
"""
from __future__ import annotations

import argparse
import collections
import datetime
import json
import os
import pathlib
import re
import sqlite3
import sys
import zoneinfo

SCRIPT_DIR = pathlib.Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from extract_common import (  # noqa: E402
    HOME,
    get_app_data_dirs,
    get_local_share_dirs,
    normalize_project,
)

GENERATOR = "neon-recap-activity-v1"
TITLE_LIMIT = 80
TITLES_PER_SOURCE = 40
MONTHS = 12


def default_year() -> int:
    return int(os.environ.get("REVIEW_YEAR", datetime.date.today().year))


def default_tz_name() -> str:
    env = os.environ.get("REVIEW_TZ") or os.environ.get("TZ") or ""
    if env:
        try:
            zoneinfo.ZoneInfo(env)
            return env
        except Exception:
            pass
    try:
        target = os.path.realpath("/etc/localtime")
        marker = "zoneinfo/"
        if marker in target:
            name = target.split(marker, 1)[1]
            zoneinfo.ZoneInfo(name)
            return name
    except Exception:
        pass
    return "UTC"


def _tzinfo(tz):
    if tz is None:
        return zoneinfo.ZoneInfo(default_tz_name())
    if isinstance(tz, str):
        return zoneinfo.ZoneInfo(tz)
    return tz


def parse_instant(value) -> int | None:
    """Return Unix milliseconds for ISO strings or numeric timestamps."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        v = float(value)
        if not (v == v) or v in (float("inf"), float("-inf")):
            return None
        if v > 1e17:
            v /= 1e6
        elif v > 1e14:
            v /= 1e3
        elif v > 1e11:
            pass  # milliseconds
        elif v > 1e8:
            v *= 1000.0
        else:
            return None
        try:
            datetime.datetime.fromtimestamp(v / 1000.0)
        except (OverflowError, OSError, ValueError):
            return None
        return int(v)
    if isinstance(value, str):
        s = value.strip()
        if not s:
            return None
        if s.isdigit():
            return parse_instant(int(s))
        try:
            iso = s.replace("Z", "+00:00")
            dt = datetime.datetime.fromisoformat(iso)
        except ValueError:
            m = re.match(r"^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)", s)
            if not m:
                return None
            try:
                dt = datetime.datetime.fromisoformat(m.group(1) + "T" + m.group(2))
            except ValueError:
                return None
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return int(dt.timestamp() * 1000)
    return None


def clean_title(value) -> str:
    if not isinstance(value, str):
        return ""
    s = re.sub(r"[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]", " ", value)
    s = re.sub(r"\s+", " ", s).strip()
    if not s:
        return ""
    s = re.sub(r"(?:https?://|www\.)\S+", "[url]", s)
    s = re.sub(r"[\w.+-]+@[\w-]+\.[\w.-]+", "[email]", s)
    if len(s) > TITLE_LIMIT:
        s = s[: TITLE_LIMIT - 1].rstrip() + "…"
    return s


def norm_project(value) -> str:
    if not value:
        return ""
    try:
        return normalize_project(str(value)) or ""
    except Exception:
        return ""


def _int(value) -> int:
    try:
        v = int(value or 0)
        return v if v > 0 else 0
    except (TypeError, ValueError):
        return 0


def usage_tokens(obj) -> dict:
    """Read common token usage shapes. Unknown keys are ignored."""
    if not isinstance(obj, dict):
        return {}
    cache = obj.get("cache") if isinstance(obj.get("cache"), dict) else {}
    prompt_details = obj.get("prompt_tokens_details") if isinstance(obj.get("prompt_tokens_details"), dict) else {}
    def pick(*names):
        for n in names:
            if n in obj and obj[n] is not None:
                return _int(obj[n])
        return 0
    out = {
        "input": pick("input_tokens", "inputTokens", "prompt_tokens", "input"),
        "output": pick("output_tokens", "outputTokens", "completion_tokens", "output"),
        "cacheRead": pick("cache_read_input_tokens", "cache_read_tokens", "cacheReadTokens", "cacheRead")
            or _int(cache.get("read")) or _int(prompt_details.get("cached_tokens")),
        "cacheWrite": pick("cache_creation_input_tokens", "cache_write_tokens", "cacheWriteTokens", "cacheWrite")
            or _int(cache.get("write")),
        "reasoning": pick("reasoning_tokens", "reasoningTokens", "reasoning"),
    }
    if not any(out.values()):
        return {}
    # OpenAI-style responses report prompt_tokens (including cached) and total_tokens.
    # Treat cached tokens as a subset there instead of adding them twice.
    total_reported = _int(obj.get("total_tokens") or obj.get("totalTokens"))
    if total_reported and abs((out["input"] + out["output"]) - total_reported) <= 2 \
            and out["cacheRead"] <= out["input"]:
        out["cacheRead"] = 0
    return out


def nested_usage(obj):
    """Find usage dictionaries directly on obj or one level down in common fields."""
    if not isinstance(obj, dict):
        return {}
    for key in ("usage", "usageMetadata", "token_usage", "tokenUsage"):
        u = usage_tokens(obj.get(key))
        if u:
            return u
    msg = obj.get("message")
    if isinstance(msg, dict):
        u = usage_tokens(msg.get("usage"))
        if u:
            return u
    return {}


def has_user_text(content) -> bool:
    if isinstance(content, str):
        s = content.strip()
        if not s:
            return False
        if s.startswith("<") and ("system-reminder" in s or "command-name" in s) and len(s) < 400:
            return False
        return True
    if isinstance(content, list):
        for block in content:
            if isinstance(block, str) and block.strip():
                return True
            if isinstance(block, dict):
                if block.get("type") in ("text", "input_text", "output_text"):
                    if str(block.get("text", "")).strip():
                        return True
        return False
    if isinstance(content, dict):
        if "SinglePart" in content and isinstance(content["SinglePart"], dict):
            return has_user_text(content["SinglePart"].get("Text", {}).get("text"))
        if "MultiPart" in content and isinstance(content["MultiPart"], list):
            return any(has_user_text(p.get("Text", {}).get("text")) for p in content["MultiPart"] if isinstance(p, dict))
        if "text" in content and isinstance(content.get("text"), str) and content["text"].strip():
            return True
        if "content" in content:
            return has_user_text(content.get("content"))
    return False


def is_tool_result_only(content) -> bool:
    if isinstance(content, list) and content:
        types = [b.get("type") for b in content if isinstance(b, dict)]
        if types and all(t in ("tool_result", "function_call_output") for t in types):
            return True
    if isinstance(content, str) and ("function_call_output" in content[:120] or "<tool_result" in content[:120]):
        return True
    return False


def text_len(content) -> int:
    if isinstance(content, str):
        return len(content)
    if isinstance(content, list):
        n = 0
        for b in content:
            if isinstance(b, str):
                n += len(b)
            elif isinstance(b, dict) and b.get("type") in ("text", "input_text", "output_text"):
                n += len(str(b.get("text", "")))
        return n
    if isinstance(content, dict):
        if "SinglePart" in content and isinstance(content["SinglePart"], dict):
            return text_len(content["SinglePart"].get("Text", {}).get("text"))
        if "MultiPart" in content and isinstance(content["MultiPart"], list):
            return sum(text_len(p.get("Text", {}).get("text")) for p in content["MultiPart"] if isinstance(p, dict))
        return text_len(content.get("text") or content.get("content"))
    return 0


class SourceAgg:
    def __init__(self, name: str, year: int, tz):
        self.name = name
        self.year = year
        self.tz = tz
        self.user = 0
        self.assistant = 0
        self.tools = 0
        self.chars_user = 0
        self.chars_assistant = 0
        self.hourly = [0] * 24
        self.monthly = [collections.Counter() for _ in range(MONTHS)]
        self.sessions = {}  # id -> {month, project, user, assistant, tools}
        self.background = set()
        self.subagent = set()
        self.projects = collections.defaultdict(lambda: {"sessions": set(), "userTurns": 0,
                                                          "assistantMessages": 0, "toolActions": 0})
        self.days = set()
        self.titles = []
        self.tokens = {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0, "reasoning": 0,
                       "monthly": [collections.Counter() for _ in range(MONTHS)]}
        self._seen = set()
        self._skipped = set()
        self.excluded = {"userTurns": 0, "assistantMessages": 0, "toolActions": 0}
        self.excluded_sessions = set()

    def skip_session(self, session):
        self._skipped.add(str(session))
        self.excluded_sessions.add(str(session))

    def _is_skipped(self, session):
        return str(session) in self._skipped

    def _split(self, ms: int):
        dt = datetime.datetime.fromtimestamp(ms / 1000.0, tz=self.tz)
        if dt.year != self.year:
            return None
        return dt.month, dt.hour, dt.date()

    def _session(self, session, month, project):
        sid = str(session) if session not in (None, "") else "__anon__"
        info = self.sessions.get(sid)
        if info is None:
            info = {"month": month, "project": project or "", "user": 0, "assistant": 0, "tools": 0}
            self.sessions[sid] = info
        elif project and not info["project"]:
            info["project"] = project
        return sid, info

    def add_user(self, ms, session, project="", chars=0, key=None):
        if self._is_skipped(session):
            parts = self._split(ms)
            if parts:
                self.excluded["userTurns"] += 1
            return False
        if key is not None:
            if key in self._seen:
                return False
            self._seen.add(key)
        parts = self._split(ms)
        if not parts:
            return False
        month, hour, day = parts
        self.user += 1
        self.chars_user += max(0, _int(chars))
        self.hourly[hour] += 1
        self.monthly[month - 1]["userTurns"] += 1
        self.days.add(day)
        sid, info = self._session(session, month, project)
        info["user"] += 1
        if not session or str(session) == "__anon__":
            sid = "__anon__"
        p = self.projects[project or ""]
        p["userTurns"] += 1
        return True

    def add_assistant(self, ms, session, project="", chars=0, key=None):
        if self._is_skipped(session):
            parts = self._split(ms)
            if parts:
                self.excluded["assistantMessages"] += 1
            return False
        if key is not None:
            if key in self._seen:
                return False
            self._seen.add(key)
        parts = self._split(ms)
        if not parts:
            return False
        month, _, _ = parts
        self.assistant += 1
        self.chars_assistant += max(0, _int(chars))
        self.monthly[month - 1]["assistantMessages"] += 1
        _, info = self._session(session, month, project)
        info["assistant"] += 1
        self.projects[project or ""]["assistantMessages"] += 1
        return True

    def add_tool(self, ms, session, project="", key=None):
        if self._is_skipped(session):
            parts = self._split(ms)
            if parts:
                self.excluded["toolActions"] += 1
            return False
        if key is not None:
            if key in self._seen:
                return False
            self._seen.add(key)
        parts = self._split(ms)
        if not parts:
            return False
        month, _, _ = parts
        self.tools += 1
        self.monthly[month - 1]["toolActions"] += 1
        _, info = self._session(session, month, project)
        info["tools"] += 1
        self.projects[project or ""]["toolActions"] += 1
        return True

    def add_token(self, ms, usage: dict):
        if not usage:
            return
        parts = self._split(ms)
        if not parts:
            return
        month = parts[0]
        for k in ("input", "output", "cacheRead", "cacheWrite", "reasoning"):
            v = _int(usage.get(k))
            if v:
                self.tokens[k] += v
                if k != "reasoning":
                    self.tokens["monthly"][month - 1][k] += v

    def add_title(self, ms, title):
        t = clean_title(title)
        if t and ms is not None:
            self.titles.append((ms, t))

    def exclude_session(self, session, reason):
        sid = str(session)
        if reason == "background":
            self.background.add(sid)
        else:
            self.subagent.add(sid)

    def finalize(self):
        # Only sessions with at least one user turn count as user sessions.
        # Sessions that happened inside subagents / task runs are listed apart.
        # A session is counted when it has any real activity in the year (at least
        # one user turn, assistant reply or tool action). Background and task
        # sub-sessions are kept apart and never merged into the user total.
        user_sessions = {sid: info for sid, info in self.sessions.items()
                         if info["user"] + info["assistant"] + info["tools"] > 0}
        sub_ids = set(self.subagent)
        background_ids = set(self.background)
        main = {sid: info for sid, info in user_sessions.items()
                if sid not in sub_ids and sid not in background_ids}
        sub_used = {sid: info for sid, info in user_sessions.items() if sid in sub_ids}
        bg_used = {sid: info for sid, info in user_sessions.items() if sid in background_ids}
        # background sessions without user input are still counted as background.
        extra_bg = len([s for s in background_ids if s not in user_sessions])
        for sid, info in main.items():
            self.monthly[info["month"] - 1]["sessions"] += 1
            self.projects[info["project"]]["sessions"].add(sid)
        # re-aggregate project session sets from main sessions only
        for p in self.projects.values():
            p["sessions"] = set()
        for sid, info in main.items():
            self.projects[info["project"]]["sessions"].add(sid)
        projects = []
        for name, p in sorted(self.projects.items(),
                              key=lambda kv: (-(kv[1]["userTurns"] + kv[1]["assistantMessages"] + kv[1]["toolActions"]), kv[0])):
            if not (p["sessions"] or p["userTurns"] or p["assistantMessages"] or p["toolActions"]):
                continue
            projects.append({
                "project": name, "sessions": len(p["sessions"]),
                "userTurns": p["userTurns"], "assistantMessages": p["assistantMessages"],
                "toolActions": p["toolActions"],
            })
        titles = sorted(self.titles, key=lambda x: -x[0])[:TITLES_PER_SOURCE]
        active_days = sorted(self.days)
        longest = run = 0
        prev = None
        for day in active_days:
            run = run + 1 if prev is not None and (day - prev).days == 1 else 1
            longest = max(longest, run)
            prev = day
        tokens = {
            "input": self.tokens["input"], "output": self.tokens["output"],
            "cacheRead": self.tokens["cacheRead"], "cacheWrite": self.tokens["cacheWrite"],
            "reasoning": self.tokens["reasoning"],
            "monthly": [{
                "month": i + 1, "input": m["input"], "output": m["output"],
                "cacheRead": m["cacheRead"], "cacheWrite": m["cacheWrite"],
            } for i, m in enumerate(self.tokens["monthly"])],
        }
        return {
            "source": self.name,
            "sessions": len(main),
            "backgroundSessions": len(bg_used) + extra_bg,
            "subagentSessions": len(sub_used) + len(self.excluded_sessions),
            "userTurns": self.user,
            "assistantMessages": self.assistant,
            "toolActions": self.tools,
            "messages": self.user + self.assistant,
            "totalCharacters": self.chars_user + self.chars_assistant,
            "activeDays": len(self.days),
            "longestStreak": longest,
            "hourly": self.hourly,
            "monthly": [{
                "month": i + 1,
                "userTurns": m["userTurns"], "assistantMessages": m["assistantMessages"],
                "toolActions": m["toolActions"], "sessions": m["sessions"],
            } for i, m in enumerate(self.monthly)],
            "projects": projects,
            "titles": [{"timestamp": ms, "title": t} for ms, t in titles],
            "tokens": tokens,
            "excluded": self.excluded,
            "_days": active_days,
        }


def _read_jsonl(path):
    try:
        with open(path, "r", encoding="utf-8", errors="ignore") as fh:
            for line in fh:
                if not line or line[0] not in "{[":
                    continue
                try:
                    yield json.loads(line)
                except Exception:
                    continue
    except OSError:
        return


def _iter_files(base: pathlib.Path, pattern: str):
    if not base.exists():
        return []
    out = []
    for p in base.glob(pattern):
        try:
            if p.is_file():
                out.append(p)
        except OSError:
            pass
    return out


def _project_from_dir(fp: pathlib.Path) -> str:
    for part in reversed(fp.parts[:-1]):
        if part.startswith(("-Users-", "-home-", "Users-", "home-")) or re.match(r"^[A-Za-z]--", part):
            return norm_project(part)
    return ""


# ---------------------------------------------------------------------------
# JSONL adapters
# ---------------------------------------------------------------------------

def scan_claude_like(agg: SourceAgg, base: pathlib.Path, *, count_subagents=True):
    all_files = _iter_files(base, "**/*.jsonl")
    sub_files = 0
    for fp in all_files:
        is_sub = "/subagents/" in fp.as_posix()
        if is_sub:
            sub_files += 1
            continue
        session_hint = fp.stem
        project = _project_from_dir(fp)
        titles_seen = []
        tool_ids = set()
        seen_asst = set()
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    if not line or line[0] != "{":
                        continue
                    if '"tool_use"' not in line and '"user"' not in line and '"assistant"' not in line \
                            and "title" not in line and "summary" not in line:
                        continue
                    try:
                        o = json.loads(line)
                    except Exception:
                        continue
                    ts = parse_instant(o.get("timestamp") or o.get("time"))
                    if ts is None:
                        continue
                    t = o.get("type")
                    if t in ("custom-title", "ai-title"):
                        titles_seen.append((ts, o.get("customTitle") or o.get("aiTitle") or o.get("title")))
                    elif t == "summary":
                        titles_seen.append((ts, o.get("summary") or o.get("title")))
                    if t not in ("user", "assistant"):
                        continue
                    if isinstance(o.get("cwd"), str) and o["cwd"]:
                        project = norm_project(o["cwd"]) or project
                    sid = o.get("sessionId") or session_hint
                    msg = o.get("message") if isinstance(o.get("message"), dict) else {}
                    if t == "user":
                        if o.get("isMeta"):
                            continue
                        content = msg.get("content", o.get("content"))
                        if is_tool_result_only(content):
                            continue
                        if not has_user_text(content):
                            continue
                        agg.add_user(ts, sid, project, chars=text_len(content))
                    else:
                        mid = msg.get("id") or o.get("uuid")
                        if mid is not None and mid in seen_asst:
                            pass
                        else:
                            seen_asst.add(mid)
                            content = msg.get("content")
                            agg.add_assistant(ts, sid, project, chars=text_len(content), key=("asst", sid, mid) if mid else None)
                            u = usage_tokens(msg.get("usage"))
                            if u:
                                agg.add_token(ts, u)
                        content = msg.get("content")
                        if isinstance(content, list):
                            for block in content:
                                if isinstance(block, dict) and block.get("type") == "tool_use":
                                    tid = block.get("id") or f"{sid}:{mid}:{block.get('name')}"
                                    if tid not in tool_ids:
                                        tool_ids.add(tid)
                                        agg.add_tool(ts, sid, project, key=("tool", sid, tid))
        except OSError:
            continue
        for ts, title in titles_seen:
            agg.add_title(ts, title)
    # Subagent transcripts are skipped entirely (they are synthetic task prompts,
    # not user conversations) and therefore never inflate user turns or sessions.


def scan_workbuddy(agg: SourceAgg, base: pathlib.Path):
    files = [p for p in _iter_files(base, "**/*.jsonl") if "/subagents/" not in p.as_posix()]
    seen_asst = set()
    for fp in files:
        project = _project_from_dir(fp)
        tool_ids = set()
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    if not line or line[0] != "{":
                        continue
                    try:
                        o = json.loads(line)
                    except Exception:
                        continue
                    ts = parse_instant(o.get("timestamp"))
                    if ts is None:
                        continue
                    t = o.get("type")
                    if t == "ai-title":
                        agg.add_title(ts, o.get("aiTitle"))
                        continue
                    if isinstance(o.get("cwd"), str) and o["cwd"]:
                        project = norm_project(o["cwd"]) or project
                    sid = o.get("sessionId") or fp.stem
                    if t == "message":
                        role = o.get("role") or (o.get("message") or {}).get("role")
                        content = o.get("content")
                        if role == "user":
                            if is_tool_result_only(content) or not has_user_text(content):
                                continue
                            agg.add_user(ts, sid, project, chars=text_len(content))
                        elif role == "assistant":
                            mid = o.get("id") or (o.get("message") or {}).get("id")
                            if mid is None or mid not in seen_asst:
                                seen_asst.add(mid)
                                agg.add_assistant(ts, sid, project, chars=text_len(content),
                                                  key=("asst", sid, mid) if mid else None)
                                u = nested_usage(o)
                                if u:
                                    agg.add_token(ts, u)
                    elif t == "function_call":
                        cid = o.get("callId") or o.get("id")
                        if cid not in tool_ids:
                            tool_ids.add(cid)
                            agg.add_tool(ts, sid, project, key=("tool", sid, cid) if cid else None)
                        u = nested_usage(o)
                        if u:
                            agg.add_token(ts, u)
                    elif t == "reasoning":
                        u = nested_usage(o)
                        if u:
                            agg.add_token(ts, u)
        except OSError:
            continue


def scan_codex_like(agg: SourceAgg, base: pathlib.Path):
    files = _iter_files(base, "**/*.jsonl")
    for fp in files:
        project = ""
        sid = fp.stem
        seen_asst = set()
        seen_tools = set()
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    if not line or line[0] != "{":
                        continue
                    try:
                        o = json.loads(line)
                    except Exception:
                        continue
                    ts = parse_instant(o.get("timestamp"))
                    p = o.get("payload") if isinstance(o.get("payload"), dict) else {}
                    t = o.get("type")
                    if t == "session_meta":
                        sid = p.get("id") or sid
                        if p.get("cwd"):
                            project = norm_project(p.get("cwd")) or project
                        continue
                    if ts is None:
                        continue
                    if t == "response_item":
                        pt = p.get("type")
                        if pt == "message":
                            role = p.get("role")
                            if role == "user":
                                content = p.get("content")
                                if has_user_text(content):
                                    agg.add_user(ts, sid, project, chars=text_len(content))
                            elif role == "assistant":
                                mid = p.get("id") or f"{sid}:{ts}"
                                if mid not in seen_asst:
                                    seen_asst.add(mid)
                                    agg.add_assistant(ts, sid, project, chars=text_len(p.get("content")),
                                                      key=("asst", sid, mid))
                        elif pt in ("function_call", "custom_tool_call", "local_shell_call", "web_search_call"):
                            cid = p.get("call_id") or p.get("id") or f"{sid}:{ts}"
                            if cid not in seen_tools:
                                seen_tools.add(cid)
                                agg.add_tool(ts, sid, project, key=("tool", sid, cid))
                    elif t == "token_usage_record":
                        u = usage_tokens(p.get("usage"))
                        if not u and isinstance(p.get("turn_token_usage"), dict):
                            u = usage_tokens(p.get("turn_token_usage"))
                        if u:
                            agg.add_token(ts, u)
        except OSError:
            continue


def scan_antigravity(agg: SourceAgg, base: pathlib.Path):
    if not base.exists():
        return
    for d in sorted(p for p in base.iterdir() if p.is_dir()):
        logs = d / ".system_generated" / "logs"
        fp = logs / "transcript.jsonl"
        if not fp.exists():
            fp = logs / "transcript_full.jsonl"
        if not fp.exists():
            continue
        sid = d.name
        events = []
        had_user = False
        seen = set()
        try:
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    if not line or line[0] != "{":
                        continue
                    try:
                        o = json.loads(line)
                    except Exception:
                        continue
                    t = o.get("type")
                    ts = parse_instant(o.get("created_at") or o.get("timestamp") or o.get("time"))
                    if ts is None:
                        continue
                    if t == "USER_INPUT":
                        content = o.get("content")
                        if has_user_text(content):
                            had_user = True
                            events.append(("user", ts, content, None))
                    elif t == "PLANNER_RESPONSE":
                        key = o.get("id") or o.get("created_at") or ts
                        if key in seen:
                            continue
                        seen.add(key)
                        content = o.get("content")
                        u = usage_tokens(o.get("usage") if isinstance(o.get("usage"), dict) else o)
                        events.append(("assistant", ts, content, u))
                    elif t == "GENERIC":
                        name = str(o.get("name") or o.get("tool") or "")
                        if name and ("tool" in name.lower() or "call" in name.lower()):
                            events.append(("tool", ts, None, None))
        except OSError:
            continue
        if not had_user:
            agg.exclude_session(sid, "background")
            continue
        for kind, ts, content, u in events:
            if kind == "user":
                agg.add_user(ts, sid, "", chars=text_len(content))
            elif kind == "assistant":
                agg.add_assistant(ts, sid, "", chars=text_len(content))
                if u:
                    agg.add_token(ts, u)
            else:
                agg.add_tool(ts, sid, "", key=("tool", sid, ts))


def scan_pi(agg: SourceAgg, base: pathlib.Path):
    for fp in _iter_files(base, "**/*.jsonl"):
        project = ""
        sid = fp.stem
        for o in _read_jsonl(fp):
            ts = parse_instant(o.get("timestamp"))
            if o.get("type") == "session":
                sid = o.get("id") or sid
                if o.get("cwd"):
                    project = norm_project(o.get("cwd")) or project
                continue
            if ts is None:
                continue
            if o.get("type") == "message" and isinstance(o.get("message"), dict):
                m = o["message"]
                role = m.get("role")
                content = m.get("content")
                if role == "user":
                    if is_tool_result_only(content) or not has_user_text(content):
                        continue
                    agg.add_user(ts, sid, project, chars=text_len(content))
                elif role == "assistant":
                    mid = m.get("responseId") or m.get("id") or f"{sid}:{ts}"
                    agg.add_assistant(ts, sid, project, chars=text_len(content), key=("asst", sid, mid))
                    if isinstance(content, list):
                        for i, b in enumerate(content):
                            if isinstance(b, dict) and b.get("type") in ("toolCall", "tool_use", "tool_call"):
                                tid = b.get("id") or f"{mid}:{i}"
                                agg.add_tool(ts, sid, project, key=("tool", sid, tid))
                    u = usage_tokens(m.get("usage"))
                    if u:
                        agg.add_token(ts, u)


def scan_codearts(agg: SourceAgg, base: pathlib.Path):
    for fp in _iter_files(base, "**/history.jsonl"):
        sid = fp.parent.name
        project = ""
        for o in _read_jsonl(fp):
            if o.get("synthetic") is True:
                continue
            ts = parse_instant(o.get("timestamp"))
            if ts is None:
                continue
            role = str(o.get("role") or "").lower()
            content = o.get("content")
            if role == "user":
                if has_user_text(content):
                    agg.add_user(ts, sid, project, chars=text_len(content))
            elif role == "assistant":
                mid = o.get("id") or f"{sid}:{ts}"
                agg.add_assistant(ts, sid, project, chars=text_len(content), key=("asst", sid, mid))
                u = usage_tokens(o.get("token_usage"))
                if u:
                    agg.add_token(ts, u)
            elif role == "tool":
                mid = o.get("id") or f"{sid}:{ts}"
                agg.add_tool(ts, sid, project, key=("tool", sid, mid))


def scan_grok(agg: SourceAgg, base: pathlib.Path):
    for fp in _iter_files(base, "**/chat_history.jsonl"):
        sid = fp.parent.name
        th = fp.parent.name
        for o in _read_jsonl(fp):
            t = o.get("type")
            if t not in ("user", "assistant"):
                continue
            if o.get("synthetic_reason"):
                continue
            ts = parse_instant(o.get("timestamp") or o.get("created_at"))
            if ts is None:
                try:
                    ts = int(fp.stat().st_mtime * 1000)
                except OSError:
                    continue
            content = o.get("content")
            if t == "user":
                if has_user_text(content):
                    agg.add_user(ts, sid, "", chars=text_len(content))
            else:
                agg.add_assistant(ts, sid, "", chars=text_len(content))


def scan_kiro(agg: SourceAgg, base: pathlib.Path):
    for fp in _iter_files(base, "**/messages.jsonl"):
        sid = fp.parent.name
        for o in _read_jsonl(fp):
            ts = parse_instant(o.get("timestamp"))
            p = o.get("payload") if isinstance(o.get("payload"), dict) else {}
            if ts is None:
                continue
            role = p.get("role") or o.get("role")
            content = p.get("content") if p else o.get("content")
            if role == "user":
                if has_user_text(content):
                    agg.add_user(ts, sid, "", chars=text_len(content))
            elif role == "assistant":
                agg.add_assistant(ts, sid, "", chars=text_len(content))


def scan_qwen(agg: SourceAgg, base: pathlib.Path):
    for fp in _iter_files(base, "**/*.jsonl"):
        project = _project_from_dir(fp)
        sid = fp.stem
        for o in _read_jsonl(fp):
            ts = parse_instant(o.get("timestamp"))
            if ts is None:
                continue
            if isinstance(o.get("cwd"), str) and o["cwd"]:
                project = norm_project(o["cwd"]) or project
            sid = o.get("sessionId") or sid
            t = o.get("type")
            msg = o.get("message") if isinstance(o.get("message"), dict) else {}
            if t == "user":
                content = msg.get("content", msg.get("parts"))
                if has_user_text(content):
                    agg.add_user(ts, sid, project, chars=text_len(content))
            elif t == "assistant":
                content = msg.get("content", msg.get("parts"))
                mid = msg.get("id") or o.get("uuid") or f"{sid}:{ts}"
                agg.add_assistant(ts, sid, project, chars=text_len(content), key=("asst", sid, mid))
                u = usage_tokens(o.get("usageMetadata"))
                if u:
                    agg.add_token(ts, u)


# ---------------------------------------------------------------------------
# SQLite adapters (strictly read-only, light tables / aggregates only)
# ---------------------------------------------------------------------------

def ro_connect(path) -> sqlite3.Connection:
    uri = f"{pathlib.Path(path).resolve().as_uri()}?mode=ro"
    return sqlite3.connect(uri, uri=True, timeout=5)


def _tables(cur):
    return {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'")}


def scan_opencode(agg: SourceAgg):
    found = []
    seen_paths = set()
    for base in get_local_share_dirs():
        for rel in ("opencode/opencode.db", "opencode/opencode-.db", "OpenCode/opencode.db"):
            p = base / rel
            if p.exists():
                try:
                    key = str(p.resolve())
                except OSError:
                    key = str(p)
                if key not in seen_paths:
                    seen_paths.add(key)
                    found.append(p)
    seen_sessions = set()
    for p in found:
        try:
            conn = ro_connect(p)
        except Exception:
            continue
        try:
            cur = conn.cursor()
            tables = _tables(cur)
            sdir = {}
            if "session_v2" in tables:
                cols = [r[1] for r in cur.execute('PRAGMA table_info("session_v2")')]
                tcol = "time_created" if "time_created" in cols else ("created_at" if "created_at" in cols else None)
                rows = cur.execute(
                    "SELECT id, title, directory%s FROM session_v2" % (", " + tcol if tcol else ", NULL")
                ).fetchall()
                for sid, title, d, tc in rows:
                    ts = parse_instant(tc)
                    if ts is not None:
                        agg.add_title(ts, title)
                    if sid in seen_sessions:
                        continue
                    seen_sessions.add(sid)
                    sdir[sid] = norm_project(d)
            if "session" in tables:
                cols = [r[1] for r in cur.execute('PRAGMA table_info("session")')]
                tcol = "time_created" if "time_created" in cols else ("created_at" if "created_at" in cols else None)
                rows = cur.execute(
                    "SELECT id, title, directory%s FROM session" % (", " + tcol if tcol else ", NULL")
                ).fetchall()
                for sid, title, d, tc in rows:
                    ts = parse_instant(tc)
                    if ts is not None:
                        agg.add_title(ts, title)
                    if sid in seen_sessions:
                        continue
                    seen_sessions.add(sid)
                    sdir[sid] = norm_project(d)
            if "message" in tables:
                # Small table (thousands of rows) with role/time/tokens in JSON data.
                for sid, tc, data in cur.execute(
                    "SELECT session_id, time_created, substr(data, 1, 4000) FROM message"
                ):
                    try:
                        obj = json.loads(data)
                    except Exception:
                        continue
                    role = obj.get("role")
                    tt = obj.get("time") if isinstance(obj.get("time"), dict) else {}
                    ts = parse_instant(tt.get("created") or tc)
                    if ts is None:
                        continue
                    proj = sdir.get(sid, "")
                    mid = obj.get("id")
                    if role == "user":
                        content = obj.get("summary")
                        # The summary field holds a title, not the prompt; count the row as one turn.
                        agg.add_user(ts, sid, proj, chars=0, key=("oc-user", sid, tt.get("created")))
                    elif role == "assistant":
                        agg.add_assistant(ts, sid, proj, key=("asst", sid, tt.get("created") or ts))
                        u = usage_tokens(obj.get("tokens"))
                        if u:
                            agg.add_token(ts, u)
            elif "session_message" in tables:
                types = {r[0] for r in cur.execute("SELECT DISTINCT type FROM session_message")}
                for sid, typ, tc in cur.execute(
                    "SELECT session_id, type, time_created FROM session_message WHERE type IN ('user','assistant')"
                ):
                    ts = parse_instant(tc)
                    if ts is None:
                        continue
                    proj = sdir.get(sid, "")
                    if typ == "user":
                        agg.add_user(ts, sid, proj)
                    else:
                        agg.add_assistant(ts, sid, proj, key=("asst", sid, tc))
        except Exception:
            continue
        finally:
            conn.close()


def scan_devin(agg: SourceAgg):
    found = []
    seen_paths = set()
    for base in get_local_share_dirs():
        for rel in ("devin/cli/sessions.db", "Devin/cli/sessions.db"):
            p = base / rel
            if p.exists():
                try:
                    key = str(p.resolve())
                except OSError:
                    key = str(p)
                if key not in seen_paths:
                    seen_paths.add(key)
                    found.append(p)
    for p in found:
        try:
            conn = ro_connect(p)
        except Exception:
            continue
        try:
            cur = conn.cursor()
            tables = _tables(cur)
            sdir = {}
            if "sessions" in tables:
                for sid, title, cwd, ts in cur.execute(
                    "SELECT id, title, working_directory, created_at FROM sessions"
                ):
                    sdir[sid] = norm_project(cwd)
                    t = parse_instant(ts)
                    if t is not None:
                        agg.add_title(t, title)
            if "prompt_history" in tables:
                for sid, content, ts in cur.execute(
                    "SELECT session_id, content, timestamp FROM prompt_history WHERE COALESCE(is_shell,0)=0"
                ):
                    t = parse_instant(ts)
                    if t is None:
                        continue
                    if has_user_text(content):
                        agg.add_user(t, sid, sdir.get(sid, ""), chars=text_len(content))
            if "tool_call_state" in tables:
                # tool_call_state has no portable timestamp; place calls at session activity time.
                rows = cur.execute(
                    "SELECT session_id, COUNT(*) FROM tool_call_state GROUP BY session_id"
                ).fetchall()
                for sid, n in rows:
                    ts = None
                    if "sessions" in tables:
                        r = cur.execute("SELECT last_activity_at, created_at FROM sessions WHERE id=?", (sid,)).fetchone()
                        if r:
                            ts = parse_instant(r[0] or r[1])
                    if ts is None:
                        continue
                    for i in range(int(n)):
                        agg.add_tool(ts, sid, sdir.get(sid, ""), key=("devin-tool", sid, i))
        except Exception:
            continue
        finally:
            conn.close()


def scan_mimocode(agg: SourceAgg):
    found = []
    seen_paths = set()
    for base in get_local_share_dirs():
        for rel in ("mimocode/mimocode.db", "MimoCode/mimocode.db"):
            p = base / rel
            if p.exists():
                try:
                    key = str(p.resolve())
                except OSError:
                    key = str(p)
                if key not in seen_paths:
                    seen_paths.add(key)
                    found.append(p)
    for p in found:
        try:
            conn = ro_connect(p)
            cur = conn.cursor()
            tables = _tables(cur)
            sdir = {}
            if "session" in tables:
                for sid, title, d, tc in cur.execute("SELECT id, title, directory, time_created FROM session"):
                    sdir[sid] = norm_project(d)
                    t = parse_instant(tc)
                    if t is not None:
                        agg.add_title(t, title)
            if "message" in tables:
                for sid, tc, data in cur.execute("SELECT session_id, time_created, substr(data,1,2000) FROM message"):
                    try:
                        obj = json.loads(data)
                    except Exception:
                        continue
                    ts = parse_instant(tc)
                    if ts is None:
                        continue
                    role = obj.get("role")
                    if role == "user":
                        agg.add_user(ts, sid, sdir.get(sid, ""))
                    elif role == "assistant":
                        agg.add_assistant(ts, sid, sdir.get(sid, ""), key=("asst", sid, tc))
                        u = usage_tokens(obj.get("tokens") or obj.get("usage"))
                        if u:
                            agg.add_token(ts, u)
            if "part" in tables:
                for sid, tc, data in cur.execute("SELECT session_id, time_created, substr(data,1,1200) FROM part"):
                    if '"tool"' not in data:
                        continue
                    try:
                        obj = json.loads(data)
                    except Exception:
                        continue
                    if obj.get("type") == "tool" or obj.get("type") == "tool-invocation":
                        ts = parse_instant(tc)
                        if ts is not None:
                            agg.add_tool(ts, sid, sdir.get(sid, ""), key=("tool", obj.get("id") or tc))
            conn.close()
        except Exception:
            continue


def scan_dsh(agg: SourceAgg):
    p = HOME / ".dsh" / "stratagate" / "memory.db"
    if not p.exists():
        return
    try:
        conn = ro_connect(p)
        cur = conn.cursor()
        tables = _tables(cur)
        if "messages" in tables:
            for msg_id, tid, role, content, created_at, tcalls in cur.execute(
                "SELECT id, thread_id, role, content, created_at, tool_calls_json FROM messages"
            ):
                ts = parse_instant(created_at)
                if ts is None:
                    continue
                if role == "user":
                    if has_user_text(content):
                        agg.add_user(ts, tid, "", chars=text_len(content))
                elif role == "assistant":
                    agg.add_assistant(ts, tid, "", chars=text_len(content), key=("asst", tid, msg_id))
                    try:
                        calls = json.loads(tcalls) if tcalls else []
                    except Exception:
                        calls = []
                    if isinstance(calls, list):
                        for i, c in enumerate(calls):
                            agg.add_tool(ts, tid, "", key=("tool", tid, msg_id, i))
                elif role == "tool":
                    agg.add_tool(ts, tid, "", key=("tool", tid, msg_id))
        if "stratagate_dsh_diagnostic_daily" in tables:
            for day, stage, model, counters in cur.execute(
                "SELECT day, stage, model, counters_json FROM stratagate_dsh_diagnostic_daily"
            ):
                try:
                    c = json.loads(counters)
                except Exception:
                    continue
                ts = parse_instant(str(day))
                if ts is None:
                    continue
                u = usage_tokens({
                    "input_tokens": c.get("inputTokens"), "output_tokens": c.get("outputTokens"),
                    "cache_read_tokens": c.get("cacheReadTokens"),
                })
                if u:
                    agg.add_token(ts, u)
        conn.close()
    except Exception:
        return


def scan_t3(agg: SourceAgg):
    p = HOME / ".t3" / "userdata" / "statev2.sqlite"
    if not p.exists():
        return
    try:
        conn = ro_connect(p)
        cur = conn.cursor()
        tables = _tables(cur)
        proj = {}
        if "orchestration_v2_projection_threads" in tables:
            for tid, pid, title, created in cur.execute(
                "SELECT thread_id, project_id, title, created_at FROM orchestration_v2_projection_threads"
            ):
                proj[tid] = pid
                ts = parse_instant(created)
                if ts is not None:
                    agg.add_title(ts, title)
        if "orchestration_v2_projection_messages" in tables:
            for tid, role, created, data in cur.execute(
                "SELECT thread_id, role, created_at, substr(payload_json,1,1200) FROM orchestration_v2_projection_messages"
            ):
                ts = parse_instant(created)
                if ts is None:
                    continue
                if role == "user":
                    agg.add_user(ts, tid, "")
                elif role == "assistant":
                    agg.add_assistant(ts, tid, "", key=("asst", tid, created))
        if "orchestration_v2_projection_turn_items" in tables:
            for tid, typ, updated, item_id in cur.execute(
                "SELECT thread_id, type, updated_at, turn_item_id FROM orchestration_v2_projection_turn_items"
            ):
                if typ in ("command_execution", "file_change", "dynamic_tool", "web_search",
                           "file_search", "subagent", "approval_request"):
                    ts = parse_instant(updated)
                    if ts is not None:
                        agg.add_tool(ts, tid, "", key=("tool", item_id))
        conn.close()
    except Exception:
        return


def scan_cursor(agg: SourceAgg):
    bases = []
    seen_paths = set()
    for base in get_app_data_dirs():
        for rel in ("Cursor/molten/molten-search-index.sqlite", "cursor/molten/molten-search-index.sqlite"):
            p = base / rel
            if p.exists():
                try:
                    key = str(p.resolve())
                except OSError:
                    key = str(p)
                if key not in seen_paths:
                    seen_paths.add(key)
                    bases.append(p)
    for p in bases:
        try:
            conn = ro_connect(p)
            cur = conn.cursor()
            tables = _tables(cur)
            smap = {}
            if "sessions" in tables:
                for sid, title, upd, ws in cur.execute("SELECT id, title, updated_at, workspace FROM sessions"):
                    smap[sid] = ws
                    ts = parse_instant(upd)
                    if ts is not None:
                        agg.add_title(ts, title)
            if "messages" in tables:
                rows = cur.execute(
                    "SELECT session, turn, idx, MIN(id) FROM messages GROUP BY session, turn, idx"
                ).fetchall()
                for sid, turn, idx, _ in rows:
                    ts = parse_instant(smap.get(sid))
                    if ts is None:
                        continue
                    if idx == 0:
                        agg.add_user(ts, sid, "")
                    else:
                        agg.add_assistant(ts, sid, "", key=("asst", sid, turn, idx))
            conn.close()
        except Exception:
            continue


def scan_lobehub(agg: SourceAgg):
    bases = []
    seen_paths = set()
    for base in get_app_data_dirs():
        for rel in ("LobeHub/lobehub-storage/local-database.sqlite3",
                    "lobehub/lobehub-storage/local-database.sqlite3"):
            p = base / rel
            if p.exists():
                try:
                    key = str(p.resolve())
                except OSError:
                    key = str(p)
                if key not in seen_paths:
                    seen_paths.add(key)
                    bases.append(p)
    for p in bases:
        try:
            conn = ro_connect(p)
            cur = conn.cursor()
            topics = 0
            for rec_id, val in cur.execute(
                "SELECT id, value FROM local_records WHERE id LIKE '%topicList%' OR id LIKE '%conversationMessages%' LIMIT 400"
            ):
                try:
                    data = json.loads(val).get("json", {}).get("data")
                except Exception:
                    continue
                if not isinstance(data, dict) or not isinstance(data.get("items"), list):
                    continue
                for it in data["items"]:
                    if not isinstance(it, dict):
                        continue
                    ts = parse_instant(it.get("createdAt") or it.get("updatedAt"))
                    if "topicList" in rec_id:
                        topics += 1
                        if ts is not None:
                            agg.add_title(ts, it.get("title"))
                    elif ts is not None and it.get("role") == "user":
                        agg.add_user(ts, it.get("topicId") or "lobehub", "", chars=text_len(it.get("content")))
                    elif ts is not None and it.get("role") == "assistant":
                        agg.add_assistant(ts, it.get("topicId") or "lobehub", "",
                                          chars=text_len(it.get("content")),
                                          key=("asst", it.get("topicId") or "", it.get("id") or ts))
                    elif ts is not None and it.get("role") in ("tool", "function"):
                        agg.add_tool(ts, it.get("topicId") or "lobehub", "")
            conn.close()
        except Exception:
            continue


def scan_minimax(agg: SourceAgg):
    p = HOME / ".minimax" / "v2" / "sqlite" / "runtime-state.sqlite"
    if not p.exists():
        return
    try:
        conn = ro_connect(p)
        cur = conn.cursor()
        tables = _tables(cur)
        if "local_runtime_message_rows" not in tables:
            conn.close()
            return
        kinds = {}
        mm_projects = {}
        if "local_runtime_sessions" in tables:
            for sid, kind, rj in cur.execute(
                "SELECT session_id, session_kind, substr(record_json,1,1500) FROM local_runtime_sessions"
            ):
                kinds[sid] = kind or ""
                try:
                    rec = json.loads(rj) if rj else {}
                except Exception:
                    rec = {}
                if isinstance(rec, dict) and rec.get("workspaceDir"):
                    mm_projects[sid] = norm_project(rec.get("workspaceDir"))
        task_sessions = {sid for sid, kind in kinds.items() if kind == "task"}
        for sid in task_sessions:
            agg.skip_session(sid)
        for sid, role, created, data in cur.execute(
            "SELECT session_id, role, created_at_ms, substr(data_json,1,800) FROM local_runtime_message_rows"
        ):
            ts = parse_instant(created)
            if ts is None:
                continue
            mm_proj = mm_projects.get(sid, "")
            if role == "user":
                agg.add_user(ts, sid, mm_proj, key=("mm-user", sid, created))
            elif role == "assistant":
                agg.add_assistant(ts, sid, mm_proj, key=("asst", sid, created))
                # tool calls embedded in assistant data
                if '"tool' in data or '"function' in data:
                    try:
                        obj = json.loads(data)
                    except Exception:
                        obj = {}
                    calls = obj.get("toolCalls") or obj.get("tool_calls") or []
                    if isinstance(calls, list):
                        for i, c in enumerate(calls):
                            cid = c.get("id") if isinstance(c, dict) else None
                            agg.add_tool(ts, sid, mm_proj, key=("tool", sid, cid or f"{created}:{i}"))
            elif role in ("tool", "function"):
                agg.add_tool(ts, sid, mm_proj, key=("tool", sid, created))
        if "local_runtime_token_usage" in tables:
            for sid, ts, i, o, r, cr, cw in cur.execute(
                "SELECT session_id, ts, input_tokens, output_tokens, reasoning_tokens, cache_read_tokens, cache_write_tokens FROM local_runtime_token_usage"
            ):
                if sid in task_sessions:
                    continue
                ms = parse_instant(ts)
                if ms is None:
                    continue
                u = usage_tokens({"input_tokens": i, "output_tokens": o, "reasoning_tokens": r,
                                  "cache_read_tokens": cr, "cache_write_tokens": cw})
                if u:
                    agg.add_token(ms, u)
        conn.close()
    except Exception:
        return


# ---------------------------------------------------------------------------
# Orchestration
# ---------------------------------------------------------------------------

ADAPTERS = [
    ("Claude Code", lambda a, h: scan_claude_like(a, h / ".claude" / "projects")),
    ("WorkBuddy", lambda a, h: scan_workbuddy(a, h / ".workbuddy" / "projects")),
    ("Codex", lambda a, h: scan_codex_like(a, h / ".codex" / "sessions")),
    ("Phanthy Code", lambda a, h: scan_codex_like(a, h / ".phanthy-code" / "codex-home" / "sessions")),
    ("Antigravity", lambda a, h: scan_antigravity(a, h / ".gemini" / "antigravity" / "brain")),
    ("Gemini CLI", lambda a, h: scan_antigravity(a, h / ".gemini" / "antigravity-cli" / "brain")),
    ("Qoder", lambda a, h: scan_claude_like(a, h / ".qoder" / "projects", count_subagents=False)),
    ("Qoder CN", lambda a, h: scan_claude_like(a, h / ".qoder-cn" / "projects", count_subagents=False)),
    ("Qwen Code", lambda a, h: scan_qwen(a, h / ".qwen" / "projects")),
    ("Pi", lambda a, h: scan_pi(a, h / ".pi" / "agent" / "sessions")),
    ("CodeArts", lambda a, h: scan_codearts(a, h / ".codearts" / "kernel" / "sessions")),
    ("Grok CLI", lambda a, h: scan_grok(a, h / ".grok" / "sessions")),
    ("Kiro", lambda a, h: scan_kiro(a, h / ".kiro" / "sessions")),
    ("OpenCode", lambda a, h: scan_opencode(a)),
    ("Devin CLI", lambda a, h: scan_devin(a)),
    ("MimoCode", lambda a, h: scan_mimocode(a)),
    ("DeepSeek Harness", lambda a, h: scan_dsh(a)),
    ("T3 Code", lambda a, h: scan_t3(a)),
    ("Cursor", lambda a, h: scan_cursor(a)),
    ("LobeHub", lambda a, h: scan_lobehub(a)),
    ("MiniMax Code", lambda a, h: scan_minimax(a)),
]


def scan(year: int, home: pathlib.Path | None = None, tz=None, only_sources=None) -> dict:
    home = pathlib.Path(home) if home is not None else HOME
    tz_name = tz if isinstance(tz, str) else (tz.key if hasattr(tz, "key") else default_tz_name())
    tz = _tzinfo(tz_name)
    sources = []
    all_days = set()
    for name, fn in ADAPTERS:
        if only_sources and name not in only_sources:
            continue
        agg = SourceAgg(name, year, tz)
        try:
            fn(agg, home)
        except Exception:
            pass
        done = agg.finalize()
        all_days.update(done.pop("_days", []))
        sources.append(done)
    sources = [s for s in sources if s["messages"] or s["toolActions"] or s["sessions"]]
    sources.sort(key=lambda s: (-s["messages"], -s["toolActions"], s["source"]))
    ordered_days = sorted(all_days)
    longest_streak = run = 0
    previous = None
    for day in ordered_days:
        run = run + 1 if previous is not None and (day - previous).days == 1 else 1
        longest_streak = max(longest_streak, run)
        previous = day

    def sum_field(key):
        return sum(s[key] for s in sources)

    totals = {
        "sessions": sum_field("sessions"),
        "backgroundSessions": sum_field("backgroundSessions"),
        "subagentSessions": sum_field("subagentSessions"),
        "userTurns": sum_field("userTurns"),
        "assistantMessages": sum_field("assistantMessages"),
        "toolActions": sum_field("toolActions"),
        "messages": sum_field("messages"),
        "totalCharacters": sum_field("totalCharacters"),
        "activeDays": len(ordered_days),
        "longestStreak": longest_streak,
        "excludedUserTurns": sum(s["excluded"]["userTurns"] for s in sources),
        "excludedAssistantMessages": sum(s["excluded"]["assistantMessages"] for s in sources),
        "excludedToolActions": sum(s["excluded"]["toolActions"] for s in sources),
    }
    hourly = [sum(s["hourly"][i] for s in sources) for i in range(24)]
    monthly = []
    for i in range(MONTHS):
        monthly.append({
            "month": i + 1,
            "userTurns": sum(s["monthly"][i]["userTurns"] for s in sources),
            "assistantMessages": sum(s["monthly"][i]["assistantMessages"] for s in sources),
            "toolActions": sum(s["monthly"][i]["toolActions"] for s in sources),
            "sessions": sum(s["monthly"][i]["sessions"] for s in sources),
        })
    projects = collections.defaultdict(lambda: {"sessions": 0, "userTurns": 0,
                                                 "assistantMessages": 0, "toolActions": 0, "sources": {}})
    for s in sources:
        for p in s["projects"]:
            cur = projects[p["project"]]
            for k in ("sessions", "userTurns", "assistantMessages", "toolActions"):
                cur[k] += p[k]
            cur["sources"][s["source"]] = p["userTurns"] + p["assistantMessages"]
    project_list = []
    for k, v in sorted(projects.items(), key=lambda kv: (-(kv[1]["userTurns"] + kv[1]["assistantMessages"]),
                                                         -kv[1]["toolActions"], kv[0])):
        if not (v["userTurns"] or v["assistantMessages"] or v["sessions"]):
            continue
        item = {"project": k, **v}
        item["sources"] = sorted(v["sources"].items(), key=lambda kv: -kv[1])[:6]
        project_list.append(item)
    token_totals = {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0, "reasoning": 0}
    token_monthly = [{"month": i + 1, "input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0}
                     for i in range(MONTHS)]
    for s in sources:
        t = s["tokens"]
        for k in token_totals:
            token_totals[k] += t[k]
        for i in range(MONTHS):
            for k in ("input", "output", "cacheRead", "cacheWrite"):
                token_monthly[i][k] += t["monthly"][i][k]
    local_usage = {
        "source": "local", "available": any(token_totals.values()),
        **token_totals, "monthly": token_monthly,
    }
    all_titles = []
    for s in sources:
        for t in s["titles"][:12]:
            all_titles.append({"source": s["source"], **t})
    all_titles.sort(key=lambda x: -x["timestamp"])
    return {
        "generator": GENERATOR,
        "generatedAt": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
        "year": year,
        "timeZone": tz_name,
        "totals": totals,
        "hourly": hourly,
        "monthly": monthly,
        "projects": project_list,
        "sources": sources,
        "titles": all_titles[:80],
        "localUsage": local_usage,
    }


def main():
    parser = argparse.ArgumentParser(description="年度回顾行为扫描（只读）")
    parser.add_argument("--year", type=int, default=default_year())
    parser.add_argument("--out", default=str(SCRIPT_DIR.parent / "data" / "recap-activity.json"))
    parser.add_argument("--home", default="")
    parser.add_argument("--tz", default="")
    args = parser.parse_args()
    result = scan(args.year, home=pathlib.Path(args.home) if args.home else None,
                  tz=args.tz or None)
    out = pathlib.Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(out.suffix + ".tmp")
    tmp.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    os.chmod(tmp, 0o600)
    os.replace(tmp, out)
    print(json.dumps({"year": result["year"], "out": str(out),
                      "sources": len(result["sources"]), **result["totals"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
