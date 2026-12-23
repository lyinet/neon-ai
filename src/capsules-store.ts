// 2027 回信时间胶囊存储层（本地 0o600 原子 JSON 持久化 + 可选 Neon Postgres 优雅同步）

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  deleteTimeCapsule as dbDeleteCapsule,
  insertTimeCapsule as dbInsertCapsule,
  listTimeCapsules as dbListCapsules,
} from "./db.js";

export interface TimeCapsule {
  id: string;
  title: string;
  content: string;
  moodTag: string;
  language: "zh" | "en";
  unlockDate: string;
  letterRef: string;
  createdAt: string;
  daysRemaining: number;
  isUnlocked: boolean;
}

export interface CreateCapsuleInput {
  title?: string;
  content: string;
  moodTag?: string;
  language?: "zh" | "en" | string;
  unlockDate?: string;
  letterRef?: string;
}

interface StoredCapsule {
  id: string;
  title: string;
  content: string;
  moodTag: string;
  language: "zh" | "en";
  unlockDate: string;
  letterRef: string;
  createdAt: string;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(currentDir, "..");
const CAPSULES_PATH = path.join(PROJECT_ROOT, "data", "capsules.json");
const DEFAULT_UNLOCK_DATE = "2027-12-23";
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

// 校验 YYYY-MM-DD 格式及真实日历日期有效性
function normalizeUnlockDate(raw?: string): string {
  const s = String(raw ?? "").trim() || DEFAULT_UNLOCK_DATE;
  const m = s.match(DATE_RE);
  if (!m) {
    throw new Error("开启日期格式无效，请使用 YYYY-MM-DD（如 2027-12-23）");
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    throw new Error(`开启日期不是有效的公历日期：${s}`);
  }
  return s;
}

// 计算距离开启日期的剩余天数及是否已可拆封
function computeCountdown(unlockDate: string): { daysRemaining: number; isUnlocked: boolean } {
  const m = unlockDate.match(DATE_RE);
  if (!m) return { daysRemaining: 0, isUnlocked: false };
  const targetUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const diffDays = Math.ceil((targetUtc - todayUtc) / 86_400_000);
  if (diffDays <= 0) {
    return { daysRemaining: 0, isUnlocked: true };
  }
  return { daysRemaining: diffDays, isUnlocked: false };
}

// 补充倒计时字段生成对外 TimeCapsule 视图
function toView(item: StoredCapsule): TimeCapsule {
  const { daysRemaining, isUnlocked } = computeCountdown(item.unlockDate);
  return {
    ...item,
    daysRemaining,
    isUnlocked,
  };
}

// 原子读取本地胶囊列表
function readLocalCapsules(): StoredCapsule[] {
  if (!fs.existsSync(CAPSULES_PATH)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(CAPSULES_PATH, "utf-8"));
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x) => x && typeof x === "object" && typeof x.id === "string" && typeof x.content === "string")
      .map((x) => ({
        id: String(x.id),
        title: String(x.title ?? ""),
        content: String(x.content),
        moodTag: String(x.moodTag ?? ""),
        language: x.language === "en" ? "en" : "zh",
        unlockDate: DATE_RE.test(String(x.unlockDate ?? "")) ? String(x.unlockDate) : DEFAULT_UNLOCK_DATE,
        letterRef: String(x.letterRef ?? ""),
        createdAt: String(x.createdAt ?? new Date().toISOString()),
      }));
  } catch {
    return [];
  }
}

// 原子写入本地胶囊文件（临时文件 + rename，严格 0o600 权限）
function writeLocalCapsules(list: StoredCapsule[]): void {
  const dir = path.dirname(CAPSULES_PATH);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `.capsules.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tmpPath, JSON.stringify(list, null, 2), { encoding: "utf-8", mode: 0o600 });
  fs.renameSync(tmpPath, CAPSULES_PATH);
  try {
    fs.chmodSync(CAPSULES_PATH, 0o600);
  } catch {
    // 忽略不支持 chmod 的平台
  }
}

// 列出全部已封存的时间胶囊（本地优先，若本地为空则优雅尝试从 Postgres 拉取）
export async function listCapsules(): Promise<TimeCapsule[]> {
  let items = readLocalCapsules();
  if (items.length === 0) {
    try {
      const dbRows = await dbListCapsules(100);
      if (dbRows.length > 0) {
        items = dbRows.map((r) => ({
          id: r.id,
          title: r.title,
          content: r.content,
          moodTag: r.mood_tag,
          language: r.language === "en" ? "en" : "zh",
          unlockDate: DATE_RE.test(r.unlock_date) ? r.unlock_date : DEFAULT_UNLOCK_DATE,
          letterRef: r.letter_ref,
          createdAt: r.created_at,
        }));
        writeLocalCapsules(items);
      }
    } catch {
      // 无数据库或连接异常时静默降级仅使用本地存储
    }
  }
  return items
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(toView);
}

// 创建并封存一条新的 2027 回信时间胶囊
export async function createCapsule(input: CreateCapsuleInput): Promise<TimeCapsule> {
  const content = typeof input?.content === "string" ? input.content.trim() : "";
  if (content.length < 4) {
    throw new Error("回信内容至少需要 4 个字符");
  }
  if (content.length > 10_000) {
    throw new Error("回信内容过长（最多 10,000 字符）");
  }

  const unlockDate = normalizeUnlockDate(input.unlockDate);
  const language: "zh" | "en" = input.language === "en" ? "en" : "zh";
  const title = typeof input.title === "string" ? input.title.trim().slice(0, 80) : "";
  const moodTag = typeof input.moodTag === "string" ? input.moodTag.trim().slice(0, 24) : "";
  const letterRef = typeof input.letterRef === "string" ? input.letterRef.trim().slice(0, 80) : "2026-annual-letter";

  const record: StoredCapsule = {
    id: crypto.randomUUID(),
    title,
    content,
    moodTag,
    language,
    unlockDate,
    letterRef,
    createdAt: new Date().toISOString(),
  };

  const list = readLocalCapsules();
  list.unshift(record);
  writeLocalCapsules(list);

  // 优雅同步写入 Postgres，失败不影响本地成功返回
  try {
    await dbInsertCapsule({
      id: record.id,
      title: record.title,
      content: record.content,
      mood_tag: record.moodTag,
      language: record.language,
      unlock_date: record.unlockDate,
      letter_ref: record.letterRef,
      created_at: record.createdAt,
    });
  } catch {
    // 静默降级为纯本地存储
  }

  return toView(record);
}

// 按 ID 删除一条时间胶囊（同步清理本地与 Postgres）
export async function removeCapsule(id: string): Promise<boolean> {
  const target = String(id ?? "").trim();
  if (!target || target.length > 120 || /[\/\\]/.test(target)) {
    throw new Error("非法的胶囊 ID");
  }

  const list = readLocalCapsules();
  const next = list.filter((item) => item.id !== target);
  const removedLocal = next.length < list.length;
  if (removedLocal) {
    writeLocalCapsules(next);
  }

  let removedDb = false;
  try {
    removedDb = await dbDeleteCapsule(target);
  } catch {
    // 静默忽略数据库删除失败
  }

  return removedLocal || removedDb;
}
