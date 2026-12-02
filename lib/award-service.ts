import "server-only";

import { randomUUID } from "node:crypto";
import { checkStreakAchievements } from "./achievements";
import { db } from "./db";
import { COMBO_TIERS, MULTIPLIER_CAP } from "./gamification";
import { addDays, startOfDay, toDateKey, toDateTime } from "./quests";
import type { FocusSessionResult } from "./types";

export const DAILY_XP_CAP = 300;
export const XP_PER_FOCUS_MINUTE = 1;
export const XP_PER_STAR = 10;
export const DAILY_STAR_CAP = 30;

export const RANKS = [
  "Apprentice",
  "Learner",
  "Scholar",
  "Achiever",
  "Master",
  "Luminary",
] as const;

export type Rank = (typeof RANKS)[number];

/** XP required to reach `level`. Level 2 needs 100, level 3 needs 300, level 4 needs 600. */
export function xpForLevel(level: number): number {
  return 50 * level * (level - 1);
}

export function levelFromXp(xp: number): number {
  const safeXp = Math.max(0, Math.floor(xp));
  let level = 1;
  while (xpForLevel(level + 1) <= safeXp) level += 1;
  return level;
}

export function rankForLevel(level: number): Rank {
  const index = Math.min(Math.max(level, 1), RANKS.length) - 1;
  return RANKS[index];
}

export interface LevelProgress {
  level: number;
  rank: Rank;
  xp: number;
  levelStartXp: number;
  nextLevelXp: number;
  xpIntoLevel: number;
  xpToNextLevel: number;
  progress: number;
}

export function levelProgress(xp: number): LevelProgress {
  const level = levelFromXp(xp);
  const levelStartXp = xpForLevel(level);
  const nextLevelXp = xpForLevel(level + 1);
  const span = nextLevelXp - levelStartXp;
  const xpIntoLevel = Math.max(0, xp - levelStartXp);

  return {
    level,
    rank: rankForLevel(level),
    xp,
    levelStartXp,
    nextLevelXp,
    xpIntoLevel,
    xpToNextLevel: Math.max(0, nextLevelXp - xp),
    progress: span > 0 ? Math.min(1, xpIntoLevel / span) : 0,
  };
}

export function streakMultiplier(streak: number): number {
  if (streak >= 30) return 1.2;
  if (streak >= 7) return 1.1;
  return 1;
}

/**
 * Combo grows with consecutive days that end with at least one quest claimed.
 * It is the consistency half of the multiplier; the streak counts focus days.
 */
export function comboMultiplier(days: number): number {
  return COMBO_TIERS.find((tier) => days >= tier.days)?.multiplier ?? 1;
}

/**
 * A combo only exists while it is alive: claimed today or yesterday. Older
 * counts are stale and are worth nothing until a daily claim restarts them.
 */
export function effectiveComboDays(
  days: number,
  lastDate: string | null,
  now: Date = new Date(),
): number {
  if (!lastDate) return 0;

  const today = toDateKey(startOfDay(now));
  const yesterday = toDateKey(addDays(startOfDay(now), -1));
  return lastDate === today || lastDate === yesterday ? Math.max(0, days) : 0;
}

/** Streak and combo stack, but never past the shared cap. */
export function xpMultiplier(streak: number, comboDays: number): number {
  const combined = streakMultiplier(streak) * comboMultiplier(comboDays);
  return Math.min(MULTIPLIER_CAP, Math.round(combined * 100) / 100);
}

/**
 * Moves the combo forward when a daily quest is claimed. A missed day resets
 * it to one.
 */
export function advanceCombo(studentId: string, now: Date = new Date()): void {
  const row = db
    .prepare("SELECT combo_days, combo_last_date FROM students WHERE id = ?")
    .get(studentId) as { combo_days: number; combo_last_date: string | null } | undefined;

  if (!row) return;

  const today = toDateKey(startOfDay(now));
  if (row.combo_last_date === today) return;

  const yesterday = toDateKey(addDays(startOfDay(now), -1));
  const days = row.combo_last_date === yesterday ? Math.max(1, row.combo_days) + 1 : 1;

  db.prepare("UPDATE students SET combo_days = ?, combo_last_date = ? WHERE id = ?").run(
    days,
    today,
    studentId,
  );
}

export function xpEarnedToday(studentId: string, now: Date = new Date()): number {
  const dayStart = startOfDay(now);
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);

  const row = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS total
         FROM xp_events
        WHERE student_id = ? AND created_at >= ? AND created_at < ?`,
    )
    .get(studentId, toDateTime(dayStart), toDateTime(dayEnd)) as {
    total: number;
  };

  return row.total;
}

/**
 * Credits stars and writes the ledger row that explains them. Used by rewards
 * that have a durable reference (a boss trophy, a calendar claim).
 */
export function grantStarsEntry(
  studentId: string,
  amount: number,
  reason: string,
  refType?: string,
  refId?: string,
  now: Date = new Date(),
): number {
  const stars = Math.max(0, Math.floor(amount));

  const run = db.transaction(() => {
    if (stars > 0) {
      db.prepare(
        `INSERT INTO star_events (id, student_id, amount, reason, ref_type, ref_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        randomUUID(),
        studentId,
        stars,
        reason,
        refType ?? null,
        refId ?? null,
        toDateTime(now),
      );
      db.prepare("UPDATE students SET stars_balance = stars_balance + ? WHERE id = ?").run(
        stars,
        studentId,
      );
    }
  });

  run();
  return grantStars(studentId, 0);
}

export function grantStars(studentId: string, amount: number): number {
  const stars = Math.max(0, Math.floor(amount));
  if (stars > 0) {
    db.prepare("UPDATE students SET stars_balance = stars_balance + ? WHERE id = ?").run(
      stars,
      studentId,
    );
  }

  const row = db
    .prepare("SELECT stars_balance FROM students WHERE id = ?")
    .get(studentId) as { stars_balance: number } | undefined;

  return row?.stars_balance ?? 0;
}

/**
 * Pays any XP clipped by the daily cap on the day it becomes available. What
 * does not fit today stays at the front of the queue for tomorrow, so a quest
 * claimed on a busy day is never worth less than its reward.
 */
export function releaseBankedXp(studentId: string, now: Date = new Date()): void {
  const today = toDateKey(startOfDay(now));

  const run = db.transaction((): void => {
    const rows = db
      .prepare(
        `SELECT id, amount
           FROM xp_bank
          WHERE student_id = ? AND paid_at IS NULL AND available_date <= ?
          ORDER BY available_date, created_at`,
      )
      .all(studentId, today) as { id: string; amount: number }[];

    for (const row of rows) {
      const remaining = Math.max(0, DAILY_XP_CAP - xpEarnedToday(studentId, now));
      const pay = Math.min(row.amount, remaining);
      if (pay <= 0) break;

      // Take the amount out of the queue before crediting it. The conditional
      // update is the receipt, so two workers releasing at once cannot pay the
      // same row twice.
      const take = db
        .prepare(
          `UPDATE xp_bank
              SET amount = amount - ?, paid_at = CASE WHEN amount - ? <= 0 THEN ? ELSE NULL END
            WHERE id = ? AND paid_at IS NULL AND amount >= ?`,
        )
        .run(pay, pay, toDateTime(now), row.id, pay);

      if (take.changes === 0) continue;

      db.prepare(
        "INSERT INTO xp_events (id, student_id, amount, reason, created_at) VALUES (?, ?, ?, 'banked_xp', ?)",
      ).run(randomUUID(), studentId, pay, toDateTime(now));
      db.prepare("UPDATE students SET xp = xp + ? WHERE id = ?").run(pay, studentId);
    }
  });

  run();
}

/** Queues capped XP for the next day and returns the amount banked. */
export function bankXp(
  studentId: string,
  amount: number,
  reason: string,
  now: Date = new Date(),
  refType?: string,
  refId?: string,
): void {
  const xp = Math.max(0, Math.floor(amount));
  if (xp === 0) return;

  db.prepare(
    `INSERT INTO xp_bank (id, student_id, amount, available_date, reason, ref_type, ref_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    studentId,
    xp,
    toDateKey(addDays(startOfDay(now), 1)),
    reason,
    refType ?? null,
    refId ?? null,
    toDateTime(now),
  );
}

/**
 * Credits one star per ten granted XP (focus time and study actions), capped at
 * 30 a day. Fixed quest and badge payouts do not pass through here.
 */
export function grantXpStars(
  studentId: string,
  grantedXp: number,
  now: Date = new Date(),
): number {
  const earned = Math.floor(Math.max(0, grantedXp) / XP_PER_STAR);
  if (earned === 0) return 0;

  const dayStart = startOfDay(now);
  const dayEnd = addDays(dayStart, 1);
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS total
         FROM star_events
        WHERE student_id = ? AND reason = 'xp_stars' AND created_at >= ? AND created_at < ?`,
    )
    .get(studentId, toDateTime(dayStart), toDateTime(dayEnd)) as { total: number };

  const stars = Math.min(earned, Math.max(0, DAILY_STAR_CAP - row.total));
  if (stars === 0) return 0;

  db.prepare(
    `INSERT INTO star_events (id, student_id, amount, reason, ref_type, ref_id, created_at)
     VALUES (?, ?, ?, 'xp_stars', NULL, NULL, ?)`,
  ).run(randomUUID(), studentId, stars, toDateTime(now));
  db.prepare("UPDATE students SET stars_balance = stars_balance + ? WHERE id = ?").run(
    stars,
    studentId,
  );

  return stars;
}

/**
 * The once-a-day bonus for the first study action. It is skipped when today's
 * bonus was already paid or queued, so a fully capped day cannot collect it
 * over and over while the ledger shows nothing.
 */
export function grantFirstAction(studentId: string, now: Date = new Date()): XpGrant | null {
  const dayStart = startOfDay(now);
  const dayEnd = addDays(dayStart, 1);
  const seen = db
    .prepare(
      `SELECT 1 AS seen FROM xp_events
        WHERE student_id = ? AND reason = 'first_action' AND created_at >= ? AND created_at < ?
        UNION ALL
       SELECT 1 AS seen FROM xp_bank
        WHERE student_id = ? AND reason = 'first_action' AND created_at >= ? AND created_at < ?
        LIMIT 1`,
    )
    .get(
      studentId,
      toDateTime(dayStart),
      toDateTime(dayEnd),
      studentId,
      toDateTime(dayStart),
      toDateTime(dayEnd),
    ) as { seen: number } | undefined;

  if (seen) return null;
  return grantXP(studentId, 5, "first_action", now);
}

export interface XpGrant {
  baseAmount: number;
  multiplier: number;
  /** Multiplier-adjusted amount before the daily cap. */
  scaled: number;
  granted: number;
  remainingAfter: number;
  totalXp: number;
  level: number;
  rank: Rank;
}

/**
 * Credits XP (scaled by the streak multiplier) while respecting the rolling
 * 300 XP daily cap, and records every credited grant in xp_events.
 */
export function grantXP(
  studentId: string,
  baseAmount: number,
  reason: string,
  now: Date = new Date(),
  options: { refType?: string; refId?: string; combo?: boolean } = {},
): XpGrant {
  const run = db.transaction((): XpGrant => {
    // Older overflow is paid before this grant so the queue keeps moving.
    releaseBankedXp(studentId, now);

    const student = db
      .prepare("SELECT xp, streak, combo_days, combo_last_date FROM students WHERE id = ?")
      .get(studentId) as
      | { xp: number; streak: number; combo_days: number; combo_last_date: string | null }
      | undefined;

    if (!student) {
      return {
        baseAmount,
        multiplier: 1,
        scaled: 0,
        granted: 0,
        remainingAfter: 0,
        totalXp: 0,
        level: 1,
        rank: rankForLevel(1),
      };
    }

    // Only quest claims read the combo; every other grant takes the streak
    // multiplier alone.
    const multiplier = options.combo
      ? xpMultiplier(
          student.streak,
          effectiveComboDays(student.combo_days, student.combo_last_date, now),
        )
      : streakMultiplier(student.streak);
    const scaled = Math.round(Math.max(0, baseAmount) * multiplier);
    const remaining = Math.max(0, DAILY_XP_CAP - xpEarnedToday(studentId, now));
    const granted = Math.min(scaled, remaining);

    if (granted > 0) {
      db.prepare(
        "INSERT INTO xp_events (id, student_id, amount, reason, created_at) VALUES (?, ?, ?, ?, ?)",
      ).run(randomUUID(), studentId, granted, reason, toDateTime(now));
      db.prepare("UPDATE students SET xp = xp + ? WHERE id = ?").run(granted, studentId);
    }

    // The cap is a delay, not a cut: whatever does not fit waits for tomorrow.
    if (scaled > granted) {
      bankXp(studentId, scaled - granted, reason, now, options.refType, options.refId);
    }

    const totalXp = student.xp + granted;
    const level = levelFromXp(totalXp);

    return {
      baseAmount,
      multiplier,
      scaled,
      granted,
      remainingAfter: remaining - granted,
      totalXp,
      level,
      rank: rankForLevel(level),
    };
  });

  return run();
}

/**
 * Persists a finished focus session, advances the day-based streak (spending
 * streak freezes to cover missed days when there are enough of them), grants
 * the multiplier-adjusted XP plus one star per ten granted XP, and awards any
 * newly crossed streak milestones.
 */
export function recordFocusSession(
  studentId: string,
  minutes: number,
  now: Date = new Date(),
): FocusSessionResult {
  const safeMinutes = Math.min(240, Math.max(1, Math.round(Number(minutes) || 0)));

  const run = db.transaction((): FocusSessionResult => {
    const todayStart = startOfDay(now);

    const prior = db
      .prepare(
        "SELECT MAX(substr(started_at, 1, 10)) AS day FROM focus_sessions WHERE student_id = ?",
      )
      .get(studentId) as { day: string | null } | undefined;

    const current = db
      .prepare("SELECT streak, streak_freezes FROM students WHERE id = ?")
      .get(studentId) as { streak: number; streak_freezes: number } | undefined;

    let streak = Math.max(1, current?.streak ?? 0);
    let freezesUsed = 0;

    if (!prior?.day) {
      streak = 1;
    } else {
      const lastDay = new Date(`${prior.day}T00:00:00`);
      const gap = Math.round(
        (todayStart.getTime() - lastDay.getTime()) / 86_400_000,
      );

      if (gap === 0) {
        // Another session on the same day never advances the streak twice.
        streak = Math.max(1, current?.streak ?? 1);
      } else if (gap === 1) {
        streak += 1;
      } else {
        const missed = gap - 1;
        // A freeze buys back one missed day. It is only spent when the held
        // freezes cover the whole gap, otherwise the streak honestly restarts.
        if ((current?.streak_freezes ?? 0) >= missed) {
          freezesUsed = missed;
          streak += 1;
        } else {
          streak = 1;
        }
      }
    }

    db.prepare(
      `UPDATE students
          SET streak = ?, longest_streak = MAX(longest_streak, ?), streak_freezes = streak_freezes - ?
        WHERE id = ?`,
    ).run(streak, streak, freezesUsed, studentId);

    db.prepare(
      "INSERT INTO focus_sessions (id, student_id, minutes, started_at) VALUES (?, ?, ?, ?)",
    ).run(randomUUID(), studentId, safeMinutes, toDateTime(now));

    if (freezesUsed > 0) {
      db.prepare(
        `INSERT INTO xp_events (id, student_id, amount, reason, note, created_at)
         VALUES (?, ?, 0, 'streak_freeze_used', ?, ?)`,
      ).run(
        randomUUID(),
        studentId,
        `${freezesUsed} freeze${freezesUsed === 1 ? "" : "s"} covered ${freezesUsed} missed day${freezesUsed === 1 ? "" : "s"}`,
        toDateTime(now),
      );
    }

    const grant = grantXP(
      studentId,
      safeMinutes * XP_PER_FOCUS_MINUTE,
      "focus_session",
      now,
    );

    const sessionStars = grantXpStars(studentId, grant.granted, now);
    const firstAction = grantFirstAction(studentId, now);

    const unlocks = checkStreakAchievements(studentId, now);
    const achievementStars = unlocks.reduce((sum, item) => sum + item.stars, 0);

    const student = db
      .prepare("SELECT xp, streak, longest_streak FROM students WHERE id = ?")
      .get(studentId) as { xp: number; streak: number; longest_streak: number };

    const progress = levelProgress(student.xp);

    return {
      ok: true,
      reason: null,
      minutes: safeMinutes,
      xp: grant.granted + (firstAction?.granted ?? 0),
      stars: sessionStars + achievementStars,
      multiplier: grant.multiplier,
      streak: student.streak,
      longestStreak: student.longest_streak,
      freezesUsed,
      level: progress.level,
      rank: progress.rank,
      achievements: unlocks.map(({ key, title, days, xp, stars }) => ({
        key,
        title,
        days,
        xp,
        stars,
      })),
    };
  });

  return run();
}
