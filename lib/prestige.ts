import "server-only";

import { randomUUID } from "node:crypto";
import { levelProgress } from "./award-service";
import { runSql, runSqlOne, runSqlExec } from "./db";
import { addDays, startOfDay, toDateKey, toDateTime } from "./quests";

export const PRESTIGE_LEVEL = 50;
export const PRESTIGE_STARS = 5;
export const PRESTIGE_MAX = 5;
export const PRESTIGE_UNDO_DAYS = 7;

export interface PrestigeEventView {
  starsSpent: number;
  undoEndsAt: string;
}

export interface PrestigeState {
  level: number;
  count: number;
  eligible: boolean;
  /** The most recent prestige that can still be taken back. */
  event: PrestigeEventView | null;
}

interface StudentRow {
  xp: number;
  stars_balance: number;
  prestige_count: number;
}

export interface PrestigeResult {
  ok: boolean;
  reason: string | null;
}

async function readStudent(studentId: string): Promise<StudentRow | undefined> {
  return (await runSqlOne<StudentRow>(
    "SELECT xp, stars_balance, prestige_count FROM students WHERE id = ?",
    [studentId],
  )) as StudentRow | undefined;
}

interface OpenPrestige {
  id: string;
  created_at: string;
  stars_spent: number;
  xp_before: number;
}

async function latestOpenEvent(studentId: string): Promise<OpenPrestige | undefined> {
  return (await runSqlOne<OpenPrestige>(
    `SELECT id, created_at, stars_spent, xp_before
       FROM prestige_events
      WHERE student_id = ? AND undone_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1`,
    [studentId],
  )) as OpenPrestige | undefined;
}

export async function getPrestigeState(studentId: string, now: Date = new Date()): Promise<PrestigeState | null> {
  const student = await readStudent(studentId);
  if (!student) return null;

  const level = levelProgress(student.xp).level;
  const open = await latestOpenEvent(studentId);
  const undoCutoff = toDateTime(addDays(startOfDay(now), -PRESTIGE_UNDO_DAYS));

  return {
    level,
    count: student.prestige_count,
    eligible:
      level >= PRESTIGE_LEVEL &&
      student.prestige_count < PRESTIGE_MAX &&
      student.stars_balance >= PRESTIGE_STARS,
    event:
      open && open.created_at >= undoCutoff
        ? {
            starsSpent: open.stars_spent,
            undoEndsAt: toDateKey(
              addDays(new Date(`${open.created_at.slice(0, 10)}T00:00:00`), PRESTIGE_UNDO_DAYS),
            ),
          }
        : null,
  };
}

/**
 * Turns a finished level 50 desk back to level one for five stars. The event row
 * records the XP and stars that were given up, which is what makes the one-week
 * undo exact rather than approximate.
 */
export async function prestige(studentId: string, now: Date = new Date()): Promise<PrestigeResult> {
    const student = await readStudent(studentId);
    if (!student) return { ok: false, reason: "No desk found." };

    const level = levelProgress(student.xp).level;
    if (level < PRESTIGE_LEVEL) {
      return { ok: false, reason: `Prestige opens at level ${PRESTIGE_LEVEL}.` };
    }
    if (student.prestige_count >= PRESTIGE_MAX) {
      return { ok: false, reason: "You have taken this desk as far as it goes." };
    }
    if (student.stars_balance < PRESTIGE_STARS) {
      return { ok: false, reason: `Prestige costs ${PRESTIGE_STARS} stars.` };
    }

    await runSqlExec(
      `INSERT INTO prestige_events (id, student_id, xp_before, stars_spent, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [randomUUID(), studentId, student.xp, PRESTIGE_STARS, toDateTime(now)],
    );

    await runSqlExec(
      "UPDATE students SET xp = 0, stars_balance = stars_balance - ?, prestige_count = prestige_count + 1 WHERE id = ?",
      [PRESTIGE_STARS, studentId],
    );

    return { ok: true, reason: null };
}

/** Restores the exact XP and stars for one week after a prestige. */
export async function undoPrestige(studentId: string, now: Date = new Date()): Promise<PrestigeResult> {
    const open = await latestOpenEvent(studentId);
    if (!open) return { ok: false, reason: "There is no recent prestige to undo." };

    const cutoff = toDateTime(addDays(startOfDay(now), -PRESTIGE_UNDO_DAYS));
    if (open.created_at < cutoff) {
      return { ok: false, reason: "The one week undo has passed." };
    }

    const updated = await runSql(
      "UPDATE prestige_events SET undone_at = ? WHERE id = ? AND undone_at IS NULL RETURNING id",
      [toDateTime(now), open.id],
    );

    if (updated.length === 0) {
      return { ok: false, reason: "That prestige was already undone." };
    }

    await runSqlExec(
      `UPDATE students
          SET xp = xp + ?, stars_balance = stars_balance + ?, prestige_count = MAX(0, prestige_count - 1)
        WHERE id = ?`,
      [open.xp_before, open.stars_spent, studentId],
    );

    return { ok: true, reason: null };
}
