import { neon as neonSql } from "@neondatabase/serverless";
import "./env.js";

// 完整年度信件/报告记录类型
export interface AnnualReportRecord {
  id: string;
  year: number;
  model: string;
  total_agents: number;
  total_sessions: number;
  total_messages: number;
  markdown_report: string;
  created_at: string;
}

// 列表展示用的年度信件摘要类型
export interface AnnualReportSummary {
  id: string;
  year: number;
  model: string;
  total_agents: number;
  total_sessions: number;
  total_messages: number;
  excerpt: string;
  char_count: number;
  created_at: string;
}

// 仅在配置了 DATABASE_URL 时创建 Serverless Postgres 客户端
export function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    return null;
  }
  return neonSql(url);
}

let chatLogsTableReady = false;
let annualReportsTableReady = false;
let timeCapsulesTableReady = false;

// 2027 回信时间胶囊数据库行结构
export interface TimeCapsuleRow {
  id: string;
  title: string;
  content: string;
  mood_tag: string;
  language: string;
  unlock_date: string;
  letter_ref: string;
  created_at: string;
}

// 确保聊天日志表存在
export async function ensureChatLogsTable() {
  const sql = getSql();
  if (!sql) return null;
  if (!chatLogsTableReady) {
    await sql`
      CREATE TABLE IF NOT EXISTS chat_logs (
        id BIGSERIAL PRIMARY KEY,
        model TEXT NOT NULL,
        prompt TEXT NOT NULL,
        response TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    chatLogsTableReady = true;
  }
  return sql;
}

// 确保年度长信/报告历史表存在
export async function ensureAnnualReportsTable() {
  const sql = getSql();
  if (!sql) return null;
  if (!annualReportsTableReady) {
    await sql`
      CREATE TABLE IF NOT EXISTS annual_reports (
        id BIGSERIAL PRIMARY KEY,
        year INTEGER NOT NULL,
        model TEXT NOT NULL,
        total_agents INTEGER NOT NULL,
        total_sessions INTEGER NOT NULL,
        total_messages INTEGER NOT NULL,
        markdown_report TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    annualReportsTableReady = true;
  }
  return sql;
}

// 将数据库行规范化为完整的 AnnualReportRecord
function toAnnualReportRecord(row: Record<string, unknown>): AnnualReportRecord {
  return {
    id: String(row.id ?? ""),
    year: Number(row.year ?? 2026),
    model: String(row.model ?? ""),
    total_agents: Number(row.total_agents ?? 0),
    total_sessions: Number(row.total_sessions ?? 0),
    total_messages: Number(row.total_messages ?? 0),
    markdown_report: String(row.markdown_report ?? ""),
    created_at:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at ?? ""),
  };
}

// 查询历史年度长信列表（默认返回最近 20 条摘要）
export async function listAnnualReports(limit = 20): Promise<AnnualReportSummary[]> {
  const sql = await ensureAnnualReportsTable();
  if (!sql) return [];
  const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 20)));
  const rows = await sql`
    SELECT
      id,
      year,
      model,
      total_agents,
      total_sessions,
      total_messages,
      LEFT(markdown_report, 180) AS excerpt,
      CHAR_LENGTH(markdown_report) AS char_count,
      created_at
    FROM annual_reports
    ORDER BY created_at DESC, id DESC
    LIMIT ${safeLimit}
  `;
  return (rows as Record<string, unknown>[]).map((row) => ({
    id: String(row.id ?? ""),
    year: Number(row.year ?? 2026),
    model: String(row.model ?? ""),
    total_agents: Number(row.total_agents ?? 0),
    total_sessions: Number(row.total_sessions ?? 0),
    total_messages: Number(row.total_messages ?? 0),
    excerpt: String(row.excerpt ?? ""),
    char_count: Number(row.char_count ?? 0),
    created_at:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at ?? ""),
  }));
}

// 按 ID 查询单篇年度长信正文
export async function getAnnualReportById(id: string): Promise<AnnualReportRecord | null> {
  const trimmed = String(id ?? "").trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const sql = await ensureAnnualReportsTable();
  if (!sql) return null;
  const rows = await sql`
    SELECT
      id,
      year,
      model,
      total_agents,
      total_sessions,
      total_messages,
      markdown_report,
      created_at
    FROM annual_reports
    WHERE id = ${trimmed}::BIGINT
    LIMIT 1
  `;
  const row = (rows as Record<string, unknown>[])[0];
  return row ? toAnnualReportRecord(row) : null;
}

// 查询最新保存的一篇年度长信正文
export async function getLatestAnnualReport(): Promise<AnnualReportRecord | null> {
  const sql = await ensureAnnualReportsTable();
  if (!sql) return null;
  const rows = await sql`
    SELECT
      id,
      year,
      model,
      total_agents,
      total_sessions,
      total_messages,
      markdown_report,
      created_at
    FROM annual_reports
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `;
  const row = (rows as Record<string, unknown>[])[0];
  return row ? toAnnualReportRecord(row) : null;
}

// 确保 2027 回信时间胶囊表存在
export async function ensureTimeCapsulesTable() {
  const sql = getSql();
  if (!sql) return null;
  if (!timeCapsulesTableReady) {
    await sql`
      CREATE TABLE IF NOT EXISTS time_capsules (
        id TEXT PRIMARY KEY,
        title TEXT,
        content TEXT NOT NULL,
        mood_tag TEXT,
        language TEXT,
        unlock_date TEXT NOT NULL,
        letter_ref TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    timeCapsulesTableReady = true;
  }
  return sql;
}

// 将数据库行规范化为 TimeCapsuleRow
function toTimeCapsuleRow(row: Record<string, unknown>): TimeCapsuleRow {
  return {
    id: String(row.id ?? ""),
    title: String(row.title ?? ""),
    content: String(row.content ?? ""),
    mood_tag: String(row.mood_tag ?? ""),
    language: String(row.language ?? "zh"),
    unlock_date: String(row.unlock_date ?? "2027-12-23"),
    letter_ref: String(row.letter_ref ?? ""),
    created_at:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at ?? ""),
  };
}

// 插入一条 2027 回信时间胶囊记录（幂等 UPSERT）
export async function insertTimeCapsule(record: {
  id: string;
  title?: string;
  content: string;
  mood_tag?: string;
  language?: string;
  unlock_date: string;
  letter_ref?: string;
  created_at?: string;
}): Promise<TimeCapsuleRow | null> {
  const sql = await ensureTimeCapsulesTable();
  if (!sql) return null;
  const rows = await sql`
    INSERT INTO time_capsules (id, title, content, mood_tag, language, unlock_date, letter_ref, created_at)
    VALUES (
      ${record.id},
      ${record.title ?? ""},
      ${record.content},
      ${record.mood_tag ?? ""},
      ${record.language ?? "zh"},
      ${record.unlock_date},
      ${record.letter_ref ?? ""},
      ${record.created_at ? record.created_at : new Date().toISOString()}
    )
    ON CONFLICT (id) DO UPDATE SET
      title = EXCLUDED.title,
      content = EXCLUDED.content,
      mood_tag = EXCLUDED.mood_tag,
      language = EXCLUDED.language,
      unlock_date = EXCLUDED.unlock_date,
      letter_ref = EXCLUDED.letter_ref
    RETURNING id, title, content, mood_tag, language, unlock_date, letter_ref, created_at
  `;
  const row = (rows as Record<string, unknown>[])[0];
  return row ? toTimeCapsuleRow(row) : null;
}

// 列出已封存的 2027 回信时间胶囊（按创建时间倒序）
export async function listTimeCapsules(limit = 50): Promise<TimeCapsuleRow[]> {
  const sql = await ensureTimeCapsulesTable();
  if (!sql) return [];
  const safeLimit = Math.max(1, Math.min(200, Math.floor(Number(limit) || 50)));
  const rows = await sql`
    SELECT id, title, content, mood_tag, language, unlock_date, letter_ref, created_at
    FROM time_capsules
    ORDER BY created_at DESC, id DESC
    LIMIT ${safeLimit}
  `;
  return (rows as Record<string, unknown>[]).map(toTimeCapsuleRow);
}

// 按 ID 删除一条时间胶囊记录
export async function deleteTimeCapsule(id: string): Promise<boolean> {
  const trimmed = String(id ?? "").trim();
  if (!trimmed) return false;
  const sql = await ensureTimeCapsulesTable();
  if (!sql) return false;
  const rows = await sql`
    DELETE FROM time_capsules
    WHERE id = ${trimmed}
    RETURNING id
  `;
  return (rows as Record<string, unknown>[]).length > 0;
}
