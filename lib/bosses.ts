import "server-only";

import { randomUUID } from "node:crypto";
import { grantStarsEntry, grantXP } from "./award-service";
import { db } from "./db";
import { startOfDay, toDateTime } from "./quests";

/**
 * Curated boss names. A sheet always gets the same name, so a boss never
 * changes identity between visits.
 */
export const BOSS_NAMES: readonly string[] = [
  "The Blank Page",
  "Margin Notes",
  "The Fog",
  "Last Chapter",
  "The Red Pen",
  "Cold Sweat",
  "Silent Clock",
  "Blank Stare",
  "The Long Night",
  "Second Guess",
  "The Review Pile",
  "Unread Pages",
] as const;

export const BOSS_XP_REWARD = 50;
export const BOSS_STAR_REWARD = 25;

export type BossState = "dormant" | "engaged" | "enraged" | "defeated" | "resurrected";

export const BOSS_STATE_LABELS: Record<BossState, string> = {
  dormant: "Dormant",
  engaged: "Engaged",
  enraged: "Enraged",
  defeated: "Defeated",
  resurrected: "Resurrected",
};

export function bossNameForSheet(sheetId: string): string {
  let hash = 0;
  for (let index = 0; index < sheetId.length; index += 1) {
    hash = (hash * 31 + sheetId.charCodeAt(index)) >>> 0;
  }
  return BOSS_NAMES[hash % BOSS_NAMES.length];
}

interface SheetBossRow {
  sheet_id: string;
  subject: string;
  title: string;
  exam_date: string | null;
  total: number;
  done: number;
  boss_id: string | null;
  boss_name: string | null;
  max_hp: number | null;
  defeated_at: string | null;
  trophies: number;
}

function sheetBossRows(studentId: string): SheetBossRow[] {
  return db
    .prepare(
      `SELECT s.id AS sheet_id, s.subject, s.title, s.exam_date,
              (SELECT COUNT(*) FROM topics t WHERE t.sheet_id = s.id) AS total,
              (SELECT COUNT(*) FROM topics t WHERE t.sheet_id = s.id AND t.status = 'done') AS done,
              b.id AS boss_id, b.name AS boss_name, b.max_hp, b.defeated_at,
              (SELECT COUNT(*) FROM inventory i
                WHERE i.student_id = s.student_id
                  AND i.item_key = 'trophy:' || b.id) AS trophies
         FROM sheets s
         LEFT JOIN bosses b ON b.sheet_id = s.id
        WHERE s.student_id = ?
        ORDER BY s.created_at DESC`,
    )
    .all(studentId) as SheetBossRow[];
}

function daysUntil(examDate: string | null, now: Date): number | null {
  if (!examDate) return null;
  const [year, month, day] = examDate.split("-").map(Number);
  if (!year || !month || !day) return null;
  const exam = new Date(year, month - 1, day);
  return Math.round((exam.getTime() - startOfDay(now).getTime()) / 86_400_000);
}

/**
 * Brings boss rows in line with the sheets: one boss per sheet that has topics,
 * HP of 100 per topic, a defeat (and its reward) the first time every topic is
 * done, and a resurrection when a finished sheet gets a new topic.
 *
 * Pass `sheetId` to reconcile a single sheet inside the transaction that just
 * changed it. Repeated calls are safe: a defeat only pays out when the
 * `defeated_at` update actually flips a row.
 */
export function syncBosses(
  studentId: string,
  now: Date = new Date(),
  sheetId?: string,
): void {
  const run = db.transaction(() => {
    const rows = sheetBossRows(studentId).filter(
      (row) => !sheetId || row.sheet_id === sheetId,
    );

    for (const row of rows) {
      if (row.total === 0) continue;

      const maxHp = 100 * row.total;
      let bossId = row.boss_id;

      if (!bossId) {
        db.prepare(
          `INSERT OR IGNORE INTO bosses
             (id, sheet_id, student_id, name, max_hp, defeated_at, created_at)
           VALUES (?, ?, ?, ?, ?, NULL, ?)`,
        ).run(
          randomUUID(),
          row.sheet_id,
          studentId,
          bossNameForSheet(row.sheet_id),
          maxHp,
          toDateTime(now),
        );
        const created = db
          .prepare("SELECT id FROM bosses WHERE sheet_id = ?")
          .get(row.sheet_id) as { id: string } | undefined;
        bossId = created?.id ?? null;
        if (!bossId) continue;
      } else if (row.max_hp !== maxHp) {
        db.prepare("UPDATE bosses SET max_hp = ? WHERE id = ?").run(maxHp, bossId);
      }

      const allDone = row.done >= row.total;

      if (allDone && !row.defeated_at) {
        const claim = db
          .prepare("UPDATE bosses SET defeated_at = ? WHERE id = ? AND defeated_at IS NULL")
          .run(toDateTime(now), bossId);

        if (claim.changes > 0) {
          // The trophy is the receipt: a boss pays once in its life, so
          // resurrecting it and defeating it again is worth nothing extra.
          const trophy = db
            .prepare(
              `INSERT OR IGNORE INTO inventory (id, student_id, item_key, acquired_at)
               VALUES (?, ?, ?, ?)`,
            )
            .run(randomUUID(), studentId, `trophy:${bossId}`, toDateTime(now));

          if (trophy.changes > 0) {
            grantXP(studentId, BOSS_XP_REWARD, "boss_defeat", now);
            grantStarsEntry(studentId, BOSS_STAR_REWARD, "boss_defeat", "boss", bossId, now);
          }
        }
      } else if (!allDone && row.defeated_at) {
        // A new topic woke the boss back up; the trophy stays in the collection.
        db.prepare("UPDATE bosses SET defeated_at = NULL WHERE id = ?").run(bossId);
      }
    }
  });

  run();
}

export interface BossBoardItem {
  bossId: string;
  sheetId: string;
  sheetTitle: string;
  subject: string;
  name: string;
  state: BossState;
  maxHp: number;
  hp: number;
  done: number;
  total: number;
  examDate: string | null;
  daysToExam: number | null;
}

function stateFor(row: SheetBossRow, daysToExam: number | null): BossState {
  if (row.defeated_at) return "defeated";
  if (row.trophies > 0) return "resurrected";
  if (row.done === 0) return "dormant";
  if (daysToExam !== null && daysToExam >= 0 && daysToExam <= 7) return "enraged";
  return "engaged";
}

/** Every boss belonging to this student, already reconciled with its sheet. */
export function getBossBoard(studentId: string, now: Date = new Date()): BossBoardItem[] {
  syncBosses(studentId, now);

  return sheetBossRows(studentId)
    .filter((row) => row.boss_id !== null && row.total > 0)
    .map((row) => {
      const daysToExam = daysUntil(row.exam_date, now);
      const maxHp = row.max_hp ?? 100 * row.total;
      return {
        bossId: row.boss_id as string,
        sheetId: row.sheet_id,
        sheetTitle: row.title,
        subject: row.subject,
        name: row.boss_name ?? bossNameForSheet(row.sheet_id),
        state: stateFor(row, daysToExam),
        maxHp,
        hp: Math.max(0, maxHp - 100 * row.done),
        done: row.done,
        total: row.total,
        examDate: row.exam_date,
        daysToExam,
      };
    });
}
