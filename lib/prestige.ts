import "server-only";

import { randomUUID } from "node:crypto";
import { levelProgress, xpForLevel } from "./award-service";
import { db } from "./db";
import { addDays, startOfDay, toDateTime } from "./quests";

export const PRESTIGE_LEVEL = 50;
export const PRESTIGE_STARS = 5;
export const PRESTIGE_MAX = 5;
export const PRESTIGE_UNDO_DAYS = 7;

export interface PrestigeEventView {
  id: string;
  createdAt: string;
  starsSpent: number;
  canUndo: boolean;
  undoEndsAt: string;
}

export interface PrestigeState {
  level: number;
  count: number;
  stars: number;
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

function readStudent(studentId: string): StudentRow | undefined {
  return db
    .prepare("SELECT xp, stars_balance, prestige_count FROM students WHERE id = ?")
    .get(studentId) as StudentRow | undefined;
}

function latestOpenEvent(studentId: string): { id: string; created_at: string; stars_spent: number } | undefined {
  return db
    .prepare(
      `SELECT id, created_at, stars_spent
         FROM prestige_events
        WHERE student_id = ? AND undone_at IS NULL
        ORDER BY created_at DESC
        LIMIT 1`,
    )
    .get(studentId) as { id: string; created_at: string; stars_spent: number } | undefined;
}

export function getPrestigeState(studentId: string, now: Date = new Date()): PrestigeState | null {
  const student = readStudent(studentId);
  if (!student) return null;

  const level = levelProgress(student.xp).level;
  const open = latestOpenEvent(studentId);
  const undoCutoff = toDateTime(addDays(startOfDay(now), -PRESTIGE_UNDO_DAYS));

  return {
    level,
    count: student.prestige_count,
    stars: student.stars_balance,
    eligible:
      level >= PRESTIGE_LEVEL &&
      student.prestige_count < PRESTIGE_MAX &&
      student.stars_balance >= PRESTIGE_STARS,
    event:
      open && open.created_at >= undoCutoff
        ? {
            id: open.id,
            createdAt: open.created_at,
            starsSpent: open.stars_spent,
            canUndo: true,
            undoEndsAt: toDateTime(addDays(new Date(`${open.created_at.slice(0, 10)}T00:00:00`), PRESTIGE_UNDO_DAYS)),
          }
        : null,
  };
}

/**
 * Turns a finished level 50 desk back to level one for five stars. The event row
 * records the XP and stars that were given up, which is what makes the one-week
 * undo exact rather than approximate.
 */
export function prestige(studentId: string, now: Date = new Date()): PrestigeResult {
  const run = db.transaction((): PrestigeResult => {
    const student = readStudent(studentId);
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
    if (student.xp < xpForLevel(PRESTIGE_LEVEL)) {
      return { ok: false, reason: "That level is not yours yet." };
    }

    db.prepare(
      `INSERT INTO prestige_events (id, student_id, xp_before, stars_spent, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(randomUUID(), studentId, student.xp, PRESTIGE_STARS, toDateTime(now));

    db.prepare(
      "UPDATE students SET xp = 0, stars_balance = stars_balance - ?, prestige_count = prestige_count + 1 WHERE id = ?",
    ).run(PRESTIGE_STARS, studentId);

    return { ok: true, reason: null };
  });

  return run();
}

/** Restores the exact XP and stars for one week after a prestige. */
export function undoPrestige(studentId: string, now: Date = new Date()): PrestigeResult {
  const run = db.transaction((): PrestigeResult => {
    const open = latestOpenEvent(studentId);
    if (!open) return { ok: false, reason: "There is no recent prestige to undo." };

    const cutoff = toDateTime(addDays(startOfDay(now), -PRESTIGE_UNDO_DAYS));
    if (open.created_at < cutoff) {
      return { ok: false, reason: "The one week undo has passed." };
    }

    const undo = db
      .prepare("UPDATE prestige_events SET undone_at = ? WHERE id = ? AND undone_at IS NULL")
      .run(toDateTime(now), open.id);

    if (undo.changes === 0) {
      return { ok: false, reason: "That prestige was already undone." };
    }

    const event = db
      .prepare("SELECT xp_before FROM prestige_events WHERE id = ?")
      .get(open.id) as { xp_before: number };

    // Add back rather than overwrite: XP earned after the prestige happened is
    // real and must survive the undo.
    db.prepare(
      `UPDATE students
          SET xp = xp + ?, stars_balance = stars_balance + ?, prestige_count = MAX(0, prestige_count - 1)
        WHERE id = ?`,
    ).run(event.xp_before, open.stars_spent, studentId);

    return { ok: true, reason: null };
  });

  return run();
}
