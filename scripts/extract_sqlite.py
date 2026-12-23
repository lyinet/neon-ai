#!/usr/bin/env python3
"""
SQLite 明文源只读提取器：严格使用 sqlite3 URI mode=ro，绝不修改任何源库，
对大库（OpenCode 25GB、Devin 4.9GB、T3 546MB）仅查轻量表或走索引并加 LIMIT。
"""
import glob
import json
import os
import pathlib
import sqlite3
from extract_common import (
    HOME,
    CorpusCollector,
    extract_texts_from_content,
    find_existing_paths,
    get_app_data_dirs,
    get_local_share_dirs,
    ts_to_date,
)


def ro_connect(path):
    """以跨平台安全且严格只读的 file:// URI 模式打开 SQLite 数据库。"""
    uri = f"{pathlib.Path(path).resolve().as_uri()}?mode=ro"
    return sqlite3.connect(uri, uri=True, timeout=5)


def extract_devin(col: CorpusCollector):
    name = "Devin CLI"
    candidates = find_existing_paths(get_local_share_dirs(), "devin/cli/sessions.db", "Devin/cli/sessions.db")
    if not candidates:
        col.init_source(name, "empty", "未检测到 sessions.db")
        return
    p = candidates[0]
    conn = ro_connect(p)
    try:
        cur = conn.cursor()
        session_cwd = {}
        sess_cnt = 0
        for sid, title, cwd, ts in cur.execute(
            "SELECT id, title, working_directory, created_at FROM sessions ORDER BY created_at DESC"
        ):
            sess_cnt += 1
            if sid:
                session_cwd[sid] = cwd
            col.add(name, title, cwd, ts, kind="title")
        for content, sid, ts in cur.execute(
            "SELECT content, session_id, timestamp FROM prompt_history "
            "WHERE COALESCE(is_shell, 0) = 0 ORDER BY timestamp DESC LIMIT 1200"
        ):
            col.add(name, content, session_cwd.get(sid), ts, kind="prompt")
        col.record_source_meta(name, sessions=sess_cnt, note="已读取 sessions 与 prompt_history（跳过 25 万行 message_nodes 大块工具输出）")
    finally:
        conn.close()


def extract_opencode(col: CorpusCollector):
    name = "OpenCode"
    existing = find_existing_paths(
        get_local_share_dirs(),
        "opencode/opencode.db",
        "opencode/opencode-.db",
        "OpenCode/opencode.db",
    )
    if not existing:
        col.init_source(name, "empty", "未检测到 opencode 数据库")
        return
    total_sess = 0
    for p in existing:
        conn = ro_connect(p)
        try:
            cur = conn.cursor()
            tables = {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            session_dir = {}
            if "session_v2" in tables:
                for sid, title, d, tc in cur.execute(
                    "SELECT id, title, directory, time_created FROM session_v2 ORDER BY time_created DESC LIMIT 500"
                ):
                    total_sess += 1
                    session_dir[sid] = d
                    if title:
                        col.add(name, title, d, tc, kind="title")
            if "session" in tables:
                for sid, title, d, tc in cur.execute(
                    "SELECT id, title, directory, time_created FROM session ORDER BY time_created DESC LIMIT 500"
                ):
                    total_sess += 1
                    session_dir[sid] = d
                    if title:
                        col.add(name, title, d, tc, kind="title")
            if "session_message" in tables:
                # 利用索引/过滤条件只查 type='user'，用 substr 截断防读大 blob
                for sid, tc, snippet in cur.execute(
                    "SELECT session_id, time_created, substr(data, 1, 2000) FROM session_message "
                    "WHERE type = 'user' ORDER BY time_created DESC LIMIT 400"
                ):
                    try:
                        obj = json.loads(snippet)
                        txt = obj.get("text") or obj.get("content") or ""
                    except Exception:
                        txt = ""
                    for t in extract_texts_from_content(txt):
                        col.add(name, t, session_dir.get(sid), tc, kind="prompt")
            if "message" in tables and "part" in tables:
                # 仅针对已记录的 session 按索引取前几条 user 消息文本（绝不扫大库全表）
                for sid in list(session_dir.keys())[:40]:
                    rows = cur.execute(
                        "SELECT m.time_created, substr(pt.data, 1, 1500) "
                        "FROM message m JOIN part pt ON pt.message_id = m.id "
                        "WHERE m.session_id = ? AND m.data LIKE '%\"role\":\"user\"%' "
                        "AND pt.data LIKE '%\"type\":\"text\"%' ORDER BY m.time_created ASC LIMIT 8",
                        (sid,),
                    ).fetchall()
                    for tc, pdata in rows:
                        try:
                            pobj = json.loads(pdata)
                            col.add(name, pobj.get("text", ""), session_dir.get(sid), tc, kind="prompt")
                        except Exception:
                            pass
        finally:
            conn.close()
    col.record_source_meta(name, sessions=total_sess, note="已读取 opencode.db 与 opencode-.db（按索引过滤，跳过大 blob）")


def extract_grok(col: CorpusCollector):
    name = "Grok CLI"
    p = HOME / ".grok/sessions/session_search.sqlite"
    sess_cnt = 0
    if p.exists():
        conn = ro_connect(p)
        try:
            cur = conn.cursor()
            sess_cnt = cur.execute("SELECT COUNT(*) FROM session_docs").fetchone()[0]
            for sid, cwd, updated_at, title, content in cur.execute(
                "SELECT session_id, cwd, updated_at, title, substr(content, 1, 800) "
                "FROM session_docs WHERE length(trim(COALESCE(title,''))) > 0 "
                "OR length(trim(COALESCE(content,''))) > 5 ORDER BY updated_at DESC LIMIT 500"
            ):
                if title:
                    col.add(name, title, cwd, updated_at, kind="title")
                if content:
                    col.add(name, content, cwd, updated_at, kind="summary")
        finally:
            conn.close()
    # 补充检查 chat_history.jsonl 中的真实用户提问（按文件大小优先抽样前 300 个避免无谓遍历空壳）
    ch_files = glob.glob(str(HOME / ".grok/sessions/**/chat_history.jsonl"), recursive=True)
    ch_files.sort(key=lambda f: os.path.getsize(f), reverse=True)
    for fp in ch_files[:300]:
        try:
            mt = os.path.getmtime(fp)
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                for idx, line in enumerate(fh):
                    if idx > 80:
                        break
                    if '"user"' not in line:
                        continue
                    obj = json.loads(line)
                    if obj.get("type") == "user" or obj.get("role") == "user":
                        for t in extract_texts_from_content(obj.get("content")):
                            col.add(name, t, None, obj.get("timestamp") or mt, kind="prompt")
        except Exception:
            pass
    if col.sources.get(name, {}).get("items", 0) == 0:
        col.record_source_meta(
            name,
            sessions=sess_cnt or len(ch_files),
            status="empty",
            note=f"扫描 {sess_cnt or len(ch_files)} 个本地会话与 chat_history.jsonl，均为空初始化会话（仅含系统提示，无真实用户输入）",
        )
    else:
        col.record_source_meta(name, sessions=sess_cnt, note="已从 session_search.sqlite 与 chat_history.jsonl 提取")


def extract_mimocode(col: CorpusCollector):
    name = "MimoCode"
    candidates = find_existing_paths(get_local_share_dirs(), "mimocode/mimocode.db", "MimoCode/mimocode.db")
    if not candidates:
        col.init_source(name, "empty", "未检测到 mimocode.db")
        return
    p = candidates[0]
    conn = ro_connect(p)
    try:
        cur = conn.cursor()
        sdir = {}
        sess_cnt = 0
        for sid, title, d, tc in cur.execute("SELECT id, title, directory, time_created FROM session ORDER BY time_created DESC"):
            sess_cnt += 1
            sdir[sid] = d
            if title:
                col.add(name, title, d, tc, kind="title")
        for sid, tc, pdata in cur.execute(
            "SELECT m.session_id, m.time_created, substr(pt.data, 1, 2000) "
            "FROM message m JOIN part pt ON pt.message_id = m.id "
            "WHERE m.data LIKE '%\"role\":\"user\"%' AND pt.data LIKE '%\"type\":\"text\"%' "
            "ORDER BY m.time_created DESC LIMIT 600"
        ):
            try:
                pobj = json.loads(pdata)
                col.add(name, pobj.get("text", ""), sdir.get(sid), tc, kind="prompt")
            except Exception:
                pass
        col.record_source_meta(name, sessions=sess_cnt, note="已读取 session 标题与 user 消息文本")
    finally:
        conn.close()


def extract_dsh(col: CorpusCollector):
    name = "DeepSeek Harness"
    p = HOME / ".dsh/stratagate/memory.db"
    if not p.exists():
        col.init_source(name, "empty", "未检测到 memory.db")
        return
    conn = ro_connect(p)
    try:
        cur = conn.cursor()
        threads = set()
        for tid, content, created_at in cur.execute(
            "SELECT thread_id, content, created_at FROM messages WHERE role = 'user' ORDER BY created_at DESC LIMIT 500"
        ):
            if tid:
                threads.add(tid)
            col.add(name, content, None, created_at, kind="prompt")
        col.record_source_meta(name, sessions=len(threads), note="已读取 messages(role='user')")
    finally:
        conn.close()


def extract_openbot(col: CorpusCollector):
    name = "OpenBot"
    candidates = find_existing_paths(get_app_data_dirs(), "OpenBot/openbot.db", "openbot/openbot.db")
    if not candidates:
        col.init_source(name, "empty", "未检测到 openbot.db")
        return
    p = candidates[0]
    conn = ro_connect(p)
    try:
        cur = conn.cursor()
        t_titles = {}
        for tid, title, created_at in cur.execute("SELECT thread_id, title, created_at FROM projection_threads"):
            t_titles[tid] = title
            col.add(name, title, None, created_at, kind="title")
        for tid, created_at, mjson in cur.execute(
            "SELECT thread_id, created_at, substr(message_json, 1, 3000) "
            "FROM projection_thread_messages WHERE author = 'user' ORDER BY created_at DESC LIMIT 400"
        ):
            try:
                obj = json.loads(mjson)
                col.add(name, obj.get("text", ""), None, created_at, kind="prompt")
            except Exception:
                pass
        col.record_source_meta(name, sessions=len(t_titles), note="已读取 projection_threads 与用户消息")
    finally:
        conn.close()


def extract_t3(col: CorpusCollector):
    name = "T3 Code"
    p = HOME / ".t3/userdata/statev2.sqlite"
    if not p.exists():
        col.init_source(name, "empty", "未检测到 statev2.sqlite")
        return
    conn = ro_connect(p)
    try:
        cur = conn.cursor()
        proj_map = {}
        # 轻量查项目创建事件以获取项目名
        for sid, pjson in cur.execute(
            "SELECT stream_id, substr(payload_json, 1, 1000) FROM orchestration_events "
            "WHERE aggregate_kind = 'project' AND event_type = 'project.created' LIMIT 200"
        ):
            try:
                obj = json.loads(pjson)
                proj_map[obj.get("projectId") or sid] = obj.get("title") or obj.get("workspaceRoot")
            except Exception:
                pass
        thread_proj = {}
        sess_cnt = 0
        for tid, pid, title, created_at in cur.execute(
            "SELECT thread_id, project_id, title, created_at FROM orchestration_v2_projection_threads LIMIT 300"
        ):
            sess_cnt += 1
            thread_proj[tid] = proj_map.get(pid)
            col.add(name, title, thread_proj[tid], created_at, kind="title")
        # 补读 thread.created 中的原始标题（防 projection 已标记为 Deleted thread）
        for occ, pjson in cur.execute(
            "SELECT occurred_at, substr(payload_json, 1, 1500) FROM orchestration_events "
            "WHERE event_type = 'thread.created' ORDER BY sequence DESC LIMIT 200"
        ):
            try:
                obj = json.loads(pjson)
                if obj.get("createdBy") == "user":
                    proj = proj_map.get(obj.get("projectId"))
                    thread_proj.setdefault(obj.get("id"), proj)
                    col.add(name, obj.get("title", ""), proj, occ, kind="title")
            except Exception:
                pass
        for tid, created_at, pjson in cur.execute(
            "SELECT thread_id, created_at, substr(payload_json, 1, 3000) "
            "FROM orchestration_v2_projection_messages WHERE role = 'user' ORDER BY created_at DESC LIMIT 400"
        ):
            try:
                obj = json.loads(pjson)
                col.add(name, obj.get("text", ""), thread_proj.get(tid), created_at, kind="prompt")
            except Exception:
                pass
        col.record_source_meta(name, sessions=sess_cnt, note="已读取 projection_threads、projection_messages 与轻量事件")
    finally:
        conn.close()


def extract_cursor(col: CorpusCollector):
    name = "Cursor"
    candidates = find_existing_paths(
        get_app_data_dirs(),
        "Cursor/molten/molten-search-index.sqlite",
        "cursor/molten/molten-search-index.sqlite",
    )
    if not candidates:
        col.init_source(name, "empty", "未检测到 molten-search-index.sqlite")
        return
    p = candidates[0]
    conn = ro_connect(p)
    try:
        cur = conn.cursor()
        smap = {}
        for sid, title, upd, ws in cur.execute("SELECT id, title, updated_at, workspace FROM sessions"):
            smap[sid] = (ws, upd)
            col.add(name, title, ws, upd, kind="title")
        # 联查 messages 与 bodies（先 fetchall 避免覆盖游标，仅保留 idx==0 的用户输入）
        msg_rows = cur.execute(
            "SELECT id, session, turn, idx FROM messages ORDER BY session, turn, idx LIMIT 300"
        ).fetchall()
        for mid, sid, turn, idx in msg_rows:
            if idx != 0:
                continue
            row = cur.execute("SELECT body FROM bodies WHERE rowid = ?", (mid,)).fetchone()
            if row and row[0]:
                ws, upd = smap.get(sid, (None, None))
                col.add(name, row[0], ws, upd, kind="prompt")
        col.record_source_meta(name, sessions=len(smap), note="已读取 molten-search-index.sqlite")
    finally:
        conn.close()


def extract_lobehub(col: CorpusCollector):
    name = "LobeHub"
    candidates = find_existing_paths(
        get_app_data_dirs(),
        "LobeHub/lobehub-storage/local-database.sqlite3",
        "lobehub/lobehub-storage/local-database.sqlite3",
    )
    if not candidates:
        col.init_source(name, "empty", "未检测到 local-database.sqlite3")
        return
    p = candidates[0]
    conn = ro_connect(p)
    try:
        cur = conn.cursor()
        topics = 0
        for rec_id, val in cur.execute(
            "SELECT id, value FROM local_records "
            "WHERE id LIKE '%topicList%' OR id LIKE '%conversationMessages%' LIMIT 200"
        ):
            try:
                data = json.loads(val).get("json", {}).get("data")
            except Exception:
                continue
            if not isinstance(data, dict):
                continue
            items = data.get("items")
            if not isinstance(items, list):
                continue
            for it in items:
                if not isinstance(it, dict):
                    continue
                if "topicList" in rec_id:
                    topics += 1
                    col.add(name, it.get("title", ""), None, it.get("createdAt") or it.get("updatedAt"), kind="title")
                elif it.get("role") == "user":
                    col.add(name, it.get("content", ""), None, it.get("createdAt") or it.get("updatedAt"), kind="prompt")
        col.record_source_meta(name, sessions=topics, note="已读取 local_records 中的 topicList 与 conversationMessages")
    finally:
        conn.close()


def run_all_sqlite(col: CorpusCollector, source_filter=None):
    """依次安全运行全部 SQLite 只读提取器，支持按源/按类筛选，单源异常不中断整体。"""
    extractors = [
        ("Devin CLI", extract_devin),
        ("OpenCode", extract_opencode),
        ("Grok CLI", extract_grok),
        ("MimoCode", extract_mimocode),
        ("DeepSeek Harness", extract_dsh),
        ("OpenBot", extract_openbot),
        ("T3 Code", extract_t3),
        ("Cursor", extract_cursor),
        ("LobeHub", extract_lobehub),
    ]
    for label, fn in extractors:
        if source_filter and not source_filter.should_run(label):
            continue
        try:
            fn(col)
        except Exception as e:
            col.record_source_meta(label, status="empty", note=f"读取异常已跳过: {type(e).__name__}")
