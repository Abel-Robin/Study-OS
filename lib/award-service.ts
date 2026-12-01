import "server-only";

import { randomUUID } from "node:crypto";
import { checkStreakAchievements } from "./achievements";
import { db } from "./db";
import { startOfDay, toDateTime } from "./quests";
import type { FocusSessionResult } from "./types";

export const DAILY_XP_CAP = 300;
export const XP_PER_FOCUS_MINUTE = 1;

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

export interface XpGrant {
  baseAmount: number;
  multiplier: number;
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
): XpGrant {
  const run = db.transaction((): XpGrant => {
    const student = db
      .prepare("SELECT xp, streak FROM students WHERE id = ?")
      .get(studentId) as { xp: number; streak: number } | undefined;

    if (!student) {
      return {
        baseAmount,
        multiplier: 1,
        granted: 0,
        remainingAfter: 0,
        totalXp: 0,
        level: 1,
        rank: rankForLevel(1),
      };
    }

    const multiplier = streakMultiplier(student.streak);
    const scaled = Math.round(Math.max(0, baseAmount) * multiplier);
    const remaining = Math.max(0, DAILY_XP_CAP - xpEarnedToday(studentId, now));
    const granted = Math.min(scaled, remaining);

    if (granted > 0) {
      db.prepare(
        "INSERT INTO xp_events (id, student_id, amount, reason, created_at) VALUES (?, ?, ?, ?, ?)",
      ).run(randomUUID(), studentId, granted, reason, toDateTime(now));
      db.prepare("UPDATE students SET xp = xp + ? WHERE id = ?").run(granted, studentId);
    }

    const totalXp = student.xp + granted;
    const level = levelFromXp(totalXp);

    return {
      baseAmount,
      multiplier,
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

    const sessionStars = Math.floor(grant.granted / 10);
    if (sessionStars > 0) grantStars(studentId, sessionStars);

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
      xp: grant.granted,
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
