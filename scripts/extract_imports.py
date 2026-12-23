#!/usr/bin/env python3
"""
手动导入包解析模块（支持 imports/ 下的 .json / .jsonl / .md / .txt / .csv）。
兼容 ChatGPT / Claude 官方导出、自定义 JSON、CSV 以及用户从豆包/WorkBuddy/Kimi/Gemini
等加密或云端工具复制回来的 Markdown/纯文本年度总结；所有条目均走统一本地正则脱敏。
"""
import csv
import json
import pathlib
import re
from extract_common import (
    IMPORTS_DIR,
    CorpusCollector,
    extract_texts_from_content,
    ts_to_date,
)

SUPPORTED_EXTS = {".json", ".jsonl", ".md", ".txt", ".csv"}

# 常见来源标签规范化展示名称
LABEL_DISPLAY = {
    "doubao": "豆包",
    "doubaowork": "DoubaoWork",
    "workbuddy": "WorkBuddy",
    "chatgpt": "ChatGPT",
    "openai": "ChatGPT",
    "claude": "Claude",
    "gemini": "Gemini",
    "kimi": "Kimi",
    "hark": "Hark",
    "grok": "Grok",
    "deepseek": "DeepSeek",
}


def _load_sidecar_meta(fp: pathlib.Path) -> dict:
    """读取同名 .meta.json（同时兼容 foo.md.meta.json 与 foo.meta.json 两种命名）。"""
    candidates = [
        fp.parent / f"{fp.name}.meta.json",
        fp.with_suffix(".meta.json"),
    ]
    for mp in candidates:
        if mp.exists():
            try:
                obj = json.loads(mp.read_text(encoding="utf-8", errors="ignore"))
                if isinstance(obj, dict):
                    return obj
            except Exception:
                pass
    return {}


def _infer_label_and_meta(fp: pathlib.Path) -> tuple[str, str | None, str | None]:
    """从 .meta.json 与文件名（如 doubao__2026-summary.md）推断 sourceLabel、project 与默认日期。"""
    meta = _load_sidecar_meta(fp)
    label = str(meta.get("sourceLabel") or meta.get("source") or "").strip()
    project = str(meta.get("project") or "").strip() or None
    default_date = ts_to_date(meta.get("date") or meta.get("uploadedAt"))

    stem = fp.stem
    if not label and "__" in stem:
        prefix = stem.split("__", 1)[0].strip()
        if prefix:
            label = prefix
    if not label:
        low = stem.lower()
        for key in LABEL_DISPLAY:
            if key in low:
                label = key
                break
    if not default_date:
        m = re.search(r"(202[56]-\d{2}-\d{2})", stem)
        if m:
            default_date = m.group(1)
        else:
            m2 = re.search(r"(202[56]-\d{2})", stem)
            if m2:
                default_date = f"{m2.group(1)}-01"
    return label, project, default_date


def _extract_date_from_line(text: str) -> str | None:
    """从文本或标题中提取 YYYY-MM-DD / YYYY-MM / YYYY年M月 日期。"""
    m = re.search(r"\b(202[56])[-/.](\d{1,2})[-/.](\d{1,2})\b", text)
    if m:
        return f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    m2 = re.search(r"(202[56])\s*年\s*(\d{1,2})\s*月(?:\s*(\d{1,2})\s*[日号])?", text)
    if m2:
        day = int(m2.group(3)) if m2.group(3) else 1
        return f"{m2.group(1)}-{int(m2.group(2)):02d}-{day:02d}"
    m3 = re.search(r"\b(202[56])-(\d{2})\b", text)
    if m3:
        return f"{m3.group(1)}-{m3.group(2)}-01"
    return None


def _format_import_project(label: str, project: str | None) -> str | None:
    """生成清晰的导入项目/来源归属名。"""
    if project:
        return project
    if not label:
        return None
    disp = LABEL_DISPLAY.get(label.lower(), label)
    return f"导入·{disp}"


def _clean_md_prefix(line: str) -> str:
    """剥离 Markdown 标题/列表/引用符号，防止正文被 sanitize 当成代码或指令噪音过滤。"""
    s = line.strip()
    s = re.sub(r"^#{1,6}\s+", "", s)
    s = re.sub(r"^>\s+", "", s)
    s = re.sub(r"^[-*+•▪◦]\s+", "", s)
    s = re.sub(r"^\d{1,3}[.、)）]\s+", "", s)
    s = re.sub(r"^\*\*(.+?)\*\*\s*[:：]?\s*", r"\1：", s)
    return s.strip()


def _parse_json_file(fp: pathlib.Path, col: CorpusCollector, source: str, proj: str | None, default_date: str | None) -> int:
    added = 0
    try:
        data = json.loads(fp.read_text(encoding="utf-8", errors="ignore"))
    except Exception:
        return 0

    # 兼容包装对象 { conversations/items/messages/questions: [...] }
    if isinstance(data, dict):
        for k in ("conversations", "items", "messages", "questions", "records", "data"):
            if isinstance(data.get(k), list):
                data = data[k]
                break
        else:
            data = [data]
    if not isinstance(data, list):
        return 0

    for item in data:
        if isinstance(item, str):
            if col.add(source, item, proj, default_date, kind="prompt"):
                added += 1
            continue
        if not isinstance(item, dict):
            continue
        ct = item.get("create_time") or item.get("created_at") or item.get("timestamp") or item.get("date") or default_date
        item_proj = item.get("project") or proj
        title = item.get("title") or item.get("name") or item.get("topic")
        if isinstance(title, str) and title.strip():
            if col.add(source, title, item_proj, ct, kind="title"):
                added += 1
        # 1) ChatGPT mapping 树结构
        if isinstance(item.get("mapping"), dict):
            for node in item["mapping"].values():
                msg = node.get("message") if isinstance(node, dict) else None
                if isinstance(msg, dict) and msg.get("author", {}).get("role") == "user":
                    parts = msg.get("content", {}).get("parts", [])
                    for txt in extract_texts_from_content(parts):
                        if col.add(source, txt, item_proj, msg.get("create_time") or ct, kind="prompt"):
                            added += 1
        # 2) Claude chat_messages 结构
        if isinstance(item.get("chat_messages"), list):
            for m in item["chat_messages"]:
                if isinstance(m, dict) and m.get("sender") in ("human", "user"):
                    if col.add(source, m.get("text", ""), item_proj, m.get("created_at") or ct, kind="prompt"):
                        added += 1
        # 3) 自定义通用字段（text/prompt/question/content/summary/questions/messages）
        for field, kind in (("prompt", "prompt"), ("question", "prompt"), ("text", "prompt"), ("content", "prompt"), ("summary", "summary")):
            val = item.get(field)
            if val:
                for txt in extract_texts_from_content(val):
                    if col.add(source, txt, item_proj, ct, kind=kind):
                        added += 1
        if isinstance(item.get("questions"), list):
            for q in item["questions"]:
                if isinstance(q, str) and col.add(source, q, item_proj, ct, kind="prompt"):
                    added += 1
        if isinstance(item.get("messages"), list):
            for m in item["messages"]:
                if isinstance(m, dict) and m.get("role", "user") in ("user", "human"):
                    for txt in extract_texts_from_content(m.get("content") or m.get("text")):
                        if col.add(source, txt, item_proj, m.get("date") or m.get("timestamp") or ct, kind="prompt"):
                            added += 1
    return added


def _parse_jsonl_file(fp: pathlib.Path, col: CorpusCollector, source: str, proj: str | None, default_date: str | None) -> int:
    added = 0
    try:
        with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
            for idx, line in enumerate(fh):
                if idx > 5000:
                    break
                s = line.strip()
                if not s:
                    continue
                try:
                    obj = json.loads(s)
                except Exception:
                    continue
                if not isinstance(obj, dict):
                    continue
                role = str(obj.get("role") or obj.get("sender") or obj.get("type") or "user").lower()
                if role not in ("user", "human", "prompt", "title", "summary", ""):
                    continue
                dt = obj.get("date") or obj.get("created_at") or obj.get("timestamp") or default_date
                ip = obj.get("project") or proj
                if obj.get("title"):
                    if col.add(source, str(obj["title"]), ip, dt, kind="title"):
                        added += 1
                raw = obj.get("text") or obj.get("prompt") or obj.get("question") or obj.get("content") or obj.get("summary")
                for txt in extract_texts_from_content(raw):
                    if col.add(source, txt, ip, dt, kind="summary" if role == "summary" else "prompt"):
                        added += 1
    except OSError:
        pass
    return added


def _parse_text_or_md_file(fp: pathlib.Path, col: CorpusCollector, source: str, label: str, proj: str | None, default_date: str | None) -> int:
    """解析 Markdown/纯文本（支持 frontmatter、# Source: 元信息、分节标题、列表项与段落）。"""
    try:
        raw = fp.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return 0
    if not raw.strip():
        return 0

    lines = raw.splitlines()
    idx = 0
    cur_date = default_date
    cur_proj = proj

    # 解析可选 YAML frontmatter
    if lines and lines[0].strip() == "---":
        for j in range(1, min(len(lines), 30)):
            if lines[j].strip() == "---":
                for fl in lines[1:j]:
                    m = re.match(r"^\s*([A-Za-z_]+)\s*:\s*(.+)$", fl)
                    if not m:
                        continue
                    k, v = m.group(1).lower(), m.group(2).strip().strip("'\"")
                    if k in ("source", "sourcelabel", "tool") and v:
                        col.imported_hints.add(v.lower())
                        if not cur_proj:
                            cur_proj = _format_import_project(v, None)
                    elif k == "project" and v:
                        cur_proj = v
                    elif k == "date" and v:
                        cur_date = ts_to_date(v) or cur_date
                idx = j + 1
                break

    added = 0
    section_title = ""
    para_buf = []

    def flush_para():
        nonlocal added
        if not para_buf:
            return
        merged = " ".join(para_buf).strip()
        para_buf.clear()
        if not merged:
            return
        d = _extract_date_from_line(merged) or cur_date
        text = f"【{section_title}】{merged}" if section_title and len(merged) < 120 and section_title not in merged else merged
        if col.add(source, text, cur_proj, d, kind="summary"):
            added += 1

    for line in lines[idx:]:
        s = line.strip()
        if not s or re.match(r"^[-=*_]{3,}$", s):
            flush_para()
            continue
        # 兼容顶部的 "# Source: 豆包" / "Source: doubao" / "Project: xxx"
        m_meta = re.match(r"^#?\s*(Source|Project|Date)\s*[:：]\s*(.+)$", s, re.I)
        if m_meta:
            k, v = m_meta.group(1).lower(), m_meta.group(2).strip()
            if k == "source" and v:
                col.imported_hints.add(v.lower())
                if not cur_proj:
                    cur_proj = _format_import_project(v, None)
            elif k == "project" and v:
                cur_proj = v
            elif k == "date":
                cur_date = ts_to_date(v) or _extract_date_from_line(v) or cur_date
            continue
        # Markdown 标题行更新章节上下文并顺手更新日期
        if re.match(r"^#{1,6}\s+", s):
            flush_para()
            clean_h = _clean_md_prefix(s)
            hd = _extract_date_from_line(clean_h)
            if hd:
                cur_date = hd
            section_title = clean_h[:40]
            if len(clean_h) >= 8:
                if col.add(source, clean_h, cur_proj, cur_date, kind="title"):
                    added += 1
            continue
        # 列表项独立成条
        if re.match(r"^(?:[-*+•▪◦]|\d{1,3}[.、)）])\s+", s):
            flush_para()
            item_txt = _clean_md_prefix(s)
            d = _extract_date_from_line(item_txt) or cur_date
            text = f"【{section_title}】{item_txt}" if section_title and len(item_txt) < 120 and section_title not in item_txt else item_txt
            if col.add(source, text, cur_proj, d, kind="summary"):
                added += 1
            continue
        para_buf.append(_clean_md_prefix(s))

    flush_para()
    return added


def _parse_csv_file(fp: pathlib.Path, col: CorpusCollector, source: str, proj: str | None, default_date: str | None) -> int:
    added = 0
    try:
        with open(fp, "r", encoding="utf-8-sig", errors="ignore", newline="") as fh:
            reader = csv.DictReader(fh)
            if not reader.fieldnames:
                return 0
            for idx, row in enumerate(reader):
                if idx > 3000:
                    break
                low_map = {str(k).strip().lower(): (v or "").strip() for k, v in row.items() if k}
                dt = (
                    low_map.get("date")
                    or low_map.get("created_at")
                    or low_map.get("timestamp")
                    or low_map.get("time")
                    or default_date
                )
                ip = low_map.get("project") or low_map.get("source") or low_map.get("category") or proj
                title = low_map.get("title") or low_map.get("topic")
                if title:
                    if col.add(source, title, ip, dt, kind="title"):
                        added += 1
                body = (
                    low_map.get("text")
                    or low_map.get("prompt")
                    or low_map.get("question")
                    or low_map.get("content")
                    or low_map.get("message")
                    or low_map.get("summary")
                )
                if body:
                    if col.add(source, body, ip, dt, kind="prompt"):
                        added += 1
    except Exception:
        pass
    return added


def extract_imports(col: CorpusCollector):
    """扫描并解析 imports/ 目录全部支持格式的手动导入文件。"""
    name = "Official Imports"
    if not IMPORTS_DIR.exists():
        col.init_source(name, "empty", "未放入手动导入文件（支持 .json/.jsonl/.md/.txt/.csv 放入 imports/）", category="import")
        return

    files = sorted(
        p for p in IMPORTS_DIR.iterdir()
        if p.is_file()
        and not p.name.startswith(".")
        and not p.name.endswith(".meta.json")
        and p.suffix.lower() in SUPPORTED_EXTS
    )
    if not files:
        col.init_source(name, "empty", "imports/ 目录暂无可解析文件（支持 .json/.jsonl/.md/.txt/.csv）", category="import")
        return

    labels_seen = []
    total_added = 0
    for fp in files:
        label, explicit_proj, default_date = _infer_label_and_meta(fp)
        # 记录导入来源线索（文件名与 sourceLabel）用于加密源补全提示
        col.imported_hints.add(fp.stem.lower())
        if label:
            col.imported_hints.add(label.lower())
            disp = LABEL_DISPLAY.get(label.lower(), label)
            if disp not in labels_seen:
                labels_seen.append(disp)
        proj = _format_import_project(label, explicit_proj)
        ext = fp.suffix.lower()
        if ext == ".json":
            total_added += _parse_json_file(fp, col, name, proj, default_date)
        elif ext == ".jsonl":
            total_added += _parse_jsonl_file(fp, col, name, proj, default_date)
        elif ext in (".md", ".txt"):
            total_added += _parse_text_or_md_file(fp, col, name, label, proj, default_date)
        elif ext == ".csv":
            total_added += _parse_csv_file(fp, col, name, proj, default_date)

    label_hint = f"（来源：{', '.join(labels_seen)}）" if labels_seen else ""
    status = "extracted" if total_added > 0 else "empty"
    col.record_source_meta(
        name,
        sessions=len(files),
        status=status,
        category="import",
        note=f"已解析 imports/ 中 {len(files)} 个文件{label_hint}，提取 {total_added} 条",
    )
