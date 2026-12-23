#!/usr/bin/env python3
"""
全盘多源 AI 对话只读扫描器入口：
- 汇总本机全部 SQLite 明文库、JSONL 对话目录、多格式 imports/ 手动导入包与加密源状态
- 支持通过 --sources / --exclude / --categories 按数据源或分类灵活筛选
- 严格只读访问，强力本地正则脱敏与去重
- 输出符合年度长信 Map-Reduce 管线契约的 data/full-corpus.json
"""
import argparse
import json
import pathlib
import sys
import time

# 确保无论从哪个工作目录运行都能导入同目录子模块
SCRIPT_DIR = pathlib.Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from extract_common import OUT_PATH, CorpusCollector, SourceFilter
from extract_sqlite import run_all_sqlite
from extract_jsonl import run_all_jsonl_and_extra


def _split_csv_arg(val: str | None) -> list[str]:
    if not val:
        return []
    return [x.strip() for x in val.split(",") if x.strip()]


def parse_args():
    parser = argparse.ArgumentParser(description="全盘多源 AI 对话只读扫描器")
    parser.add_argument(
        "--sources",
        type=str,
        default="",
        help='仅扫描指定名称的数据源（逗号分隔，大小写不敏感，如 "Claude Code,Devin CLI,Official Imports"）',
    )
    parser.add_argument(
        "--exclude",
        type=str,
        default="",
        help='排除指定名称的数据源（逗号分隔，大小写不敏感，如 "T3 Code,ZCode"）',
    )
    parser.add_argument(
        "--categories",
        type=str,
        default="",
        help='仅扫描指定分类（逗号分隔：coding,chat,import,encrypted）',
    )
    return parser.parse_args()


def main():
    args = parse_args()
    source_filter = SourceFilter(
        include_sources=_split_csv_arg(args.sources),
        exclude_sources=_split_csv_arg(args.exclude),
        categories=_split_csv_arg(args.categories),
    )

    t0 = time.time()
    col = CorpusCollector()

    # 1. 扫描 SQLite 明文源（严格只读）
    run_all_sqlite(col, source_filter=source_filter)

    # 2. 扫描 JSONL 目录、多格式 imports/ 与加密客户端状态
    run_all_jsonl_and_extra(col, source_filter=source_filter)

    # 3. 汇总并写入 data/full-corpus.json
    output = col.build_output()
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as fh:
        json.dump(output, fh, ensure_ascii=False, indent=2)

    elapsed = time.time() - t0
    size_kb = OUT_PATH.stat().st_size / 1024.0
    print(f"已写入: {OUT_PATH} ({size_kb:.1f} KB, 耗时 {elapsed:.2f}s)")
    if source_filter.is_active():
        print(
            f"筛选条件: sources={sorted(source_filter.include_sources)} "
            f"exclude={sorted(source_filter.exclude_sources)} "
            f"categories={sorted(source_filter.categories)}"
        )
    print(
        f"时间跨度: {output['dateRange']['min']} ~ {output['dateRange']['max']} | "
        f"成功提取源: {output['totalSourcesExtracted']}/{len(output['sourcesScanned'])} | "
        f"识别真实项目: {output['totalProjects']} | 去重有效条数: {output['totalItems']}"
    )
    print("数据源明细:")
    for s in output["sourcesScanned"]:
        print(
            f"  - {s['name']:<18} [{s['category']:<9}|{s['status']:<9}] "
            f"sessions={s['sessions']:<4} items={s['items']:<4} "
            f"{(s['minDate'] or '-'):<10}..{(s['maxDate'] or '-'):<10} {s['note']}"
        )
    print("月度分布:", {k: len(v) for k, v in output["byMonth"].items()})
    print("Top 12 项目:", [(p["project"], p["itemCount"]) for p in output["projects"][:12]])


if __name__ == "__main__":
    main()
