import "server-only";

import { randomUUID } from "node:crypto";
import { checkStreakAchievements } from "./achievements";
import { runSql, runSqlOne, runSqlExec } from "./db";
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
export async function advanceCombo(studentId: string, now: Date = new Date()): Promise<void> {
  const row = (await runSqlOne<{ combo_days: number; combo_last_date: string | null }>(
    "SELECT combo_days, combo_last_date FROM students WHERE id = ?",
    [studentId],
  )) as { combo_days: number; combo_last_date: string | null } | undefined;

  if (!row) return;

  const today = toDateKey(startOfDay(now));
  if (row.combo_last_date === today) return;

  const yesterday = toDateKey(addDays(startOfDay(now), -1));
  const days = row.combo_last_date === yesterday ? Math.max(1, row.combo_days) + 1 : 1;

  await runSqlExec("UPDATE students SET combo_days = ?, combo_last_date = ? WHERE id = ?", [
    days,
    today,
    studentId,
  ]);
}

export async function xpEarnedToday(studentId: string, now: Date = new Date()): Promise<number> {
  const dayStart = startOfDay(now);
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);

  const row = (await runSqlOne<{ total: number }>(
    `SELECT COALESCE(SUM(amount), 0) AS total
       FROM xp_events
      WHERE student_id = ? AND created_at >= ? AND created_at < ?`,
    [studentId, toDateTime(dayStart), toDateTime(dayEnd)],
  )) as { total: number };

  return row.total;
}

/**
 * Credits stars and writes the ledger row that explains them. Used by rewards
 * that have a durable reference (a boss trophy, a calendar claim). The ledger
 * row and the balance move together in one statement.
 */
export async function grantStarsEntry(
  studentId: string,
  amount: number,
  reason: string,
  refType?: string,
  refId?: string,
  now: Date = new Date(),
): Promise<number> {
  const stars = Math.max(0, Math.floor(amount));
  if (stars === 0) return await grantStars(studentId, 0);

  const row = (await runSqlOne<{ balance: number }>(
    `WITH paid AS (
       INSERT INTO star_events (id, student_id, amount, reason, ref_type, ref_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       RETURNING 1
     )
     UPDATE students SET stars_balance = stars_balance + ? WHERE id = ?
     RETURNING stars_balance AS balance`,
    [randomUUID(), studentId, stars, reason, refType ?? null, refId ?? null, toDateTime(now), stars, studentId],
  )) as { balance: number } | undefined;

  return row?.balance ?? 0;
}

export async function grantStars(studentId: string, amount: number): Promise<number> {
  const stars = Math.max(0, Math.floor(amount));
  if (stars > 0) {
    await runSqlExec("UPDATE students SET stars_balance = stars_balance + ? WHERE id = ?", [stars, studentId]);
  }

  const row = (await runSqlOne<{ stars_balance: number }>(
    "SELECT stars_balance FROM students WHERE id = ?",
    [studentId],
  )) as { stars_balance: number } | undefined;

  return row?.stars_balance ?? 0;
}

/**
 * Pays any XP clipped by the daily cap on the day it becomes available. What
 * does not fit today stays at the front of the queue for tomorrow, so a quest
 * claimed on a busy day is never worth less than its reward.
 */
export async function releaseBankedXp(studentId: string, now: Date = new Date()): Promise<void> {
  const today = toDateKey(startOfDay(now));

  const rows = (await runSql<{ id: string; amount: number }>(
    `SELECT id, amount
       FROM xp_bank
      WHERE student_id = ? AND paid_at IS NULL AND available_date <= ?
      ORDER BY available_date, created_at`,
    [studentId, today],
  )) as { id: string; amount: number }[];

  for (const row of rows) {
    const remaining = Math.max(0, DAILY_XP_CAP - (await xpEarnedToday(studentId, now)));
    const pay = Math.min(row.amount, remaining);
    if (pay <= 0) break;

    const updated = await runSql(
      `UPDATE xp_bank
          SET amount = amount - ?, paid_at = CASE WHEN amount - ? <= 0 THEN ? ELSE NULL END
        WHERE id = ? AND paid_at IS NULL AND amount >= ?
        RETURNING id`,
      [pay, pay, toDateTime(now), row.id, pay],
    );

    if (updated.length === 0) continue;

    await runSqlExec(
      "INSERT INTO xp_events (id, student_id, amount, reason, created_at) VALUES (?, ?, ?, 'banked_xp', ?)",
      [randomUUID(), studentId, pay, toDateTime(now)],
    );
    await runSqlExec("UPDATE students SET xp = xp + ? WHERE id = ?", [pay, studentId]);
  }
}

/** Queues capped XP for the next day and returns the amount banked. */
export async function bankXp(
  studentId: string,
  amount: number,
  reason: string,
  now: Date = new Date(),
  refType?: string,
  refId?: string,
): Promise<void> {
  const xp = Math.max(0, Math.floor(amount));
  if (xp === 0) return;

  await runSqlExec(
    `INSERT INTO xp_bank (id, student_id, amount, available_date, reason, ref_type, ref_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      randomUUID(),
      studentId,
      xp,
      toDateKey(addDays(startOfDay(now), 1)),
      reason,
      refType ?? null,
      refId ?? null,
      toDateTime(now),
    ],
  );
}

/**
 * Credits one star per ten granted XP (focus time and study actions), capped at
 * 30 a day. Fixed quest and badge payouts do not pass through here. The cap
 * check, the ledger row and the balance are one statement.
 */
export async function grantXpStars(
  studentId: string,
  grantedXp: number,
  now: Date = new Date(),
): Promise<number> {
  const earned = Math.floor(Math.max(0, grantedXp) / XP_PER_STAR);
  if (earned === 0) return 0;

  const dayStart = startOfDay(now);
  const dayEnd = addDays(dayStart, 1);
  const row = (await runSqlOne<{ paid: number }>(
    `WITH spent AS (
       SELECT COALESCE(SUM(amount), 0)::int AS total
         FROM star_events
        WHERE student_id = ? AND reason = 'xp_stars' AND created_at >= ? AND created_at < ?
     ), pay AS (
       SELECT LEAST(?::int, GREATEST(0, ?::int - (SELECT total FROM spent)))::int AS amount
     ), paid AS (
       INSERT INTO star_events (id, student_id, amount, reason, ref_type, ref_id, created_at)
       SELECT ?, ?, amount, 'xp_stars', NULL, NULL, ? FROM pay WHERE amount > 0
       RETURNING amount
     )
     UPDATE students SET stars_balance = stars_balance + COALESCE((SELECT amount FROM paid), 0)
      WHERE id = ?
     RETURNING COALESCE((SELECT amount FROM paid), 0)::int AS paid`,
    [
      studentId,
      toDateTime(dayStart),
      toDateTime(dayEnd),
      earned,
      DAILY_STAR_CAP,
      randomUUID(),
      studentId,
      toDateTime(now),
      studentId,
    ],
  )) as { paid: number } | undefined;

  return row?.paid ?? 0;
}

/**
 * The once-a-day bonus for the first study action. It is skipped when today's
 * bonus was already paid or queued, so a fully capped day cannot collect it
 * over and over while the ledger shows nothing.
 */
export async function grantFirstAction(studentId: string, now: Date = new Date()): Promise<XpGrant | null> {
  const dayStart = startOfDay(now);
  const dayEnd = addDays(dayStart, 1);
  const seen = (await runSqlOne<{ seen: number }>(
    `SELECT 1 AS seen FROM xp_events
      WHERE student_id = ? AND reason = 'first_action' AND created_at >= ? AND created_at < ?
      UNION ALL
     SELECT 1 AS seen FROM xp_bank
      WHERE student_id = ? AND reason = 'first_action' AND created_at >= ? AND created_at < ?
      LIMIT 1`,
    [
      studentId,
      toDateTime(dayStart),
      toDateTime(dayEnd),
      studentId,
      toDateTime(dayStart),
      toDateTime(dayEnd),
    ],
  )) as { seen: number } | undefined;

  if (seen) return null;
  return await grantXP(studentId, 5, "first_action", now);
}

interface GrantContext {
  student: { xp: number; streak: number; combo_days: number; combo_last_date: string | null } | null;
  earnedToday: number;
  banked: { id: string; amount: number }[];
}

/**
 * One read for everything a grant needs: the student row, today's XP and any
 * banked XP that has come due. This used to be three separate statements.
 */
async function readGrantContext(studentId: string, now: Date): Promise<GrantContext> {
  const dayStart = startOfDay(now);
  const row = (await runSqlOne<{
    student: GrantContext["student"];
    earned_today: number;
    banked: { id: string; amount: number }[];
  }>(
    `SELECT
       (SELECT to_jsonb(s) FROM (SELECT xp, streak, combo_days, combo_last_date FROM students WHERE id = ?) s) AS student,
       (SELECT COALESCE(SUM(amount), 0)::int FROM xp_events
         WHERE student_id = ? AND created_at >= ? AND created_at < ?) AS earned_today,
       (SELECT COALESCE(json_agg(json_build_object('id', id, 'amount', amount)), '[]'::json)
          FROM xp_bank WHERE student_id = ? AND paid_at IS NULL AND available_date <= ?) AS banked`,
    [
      studentId,
      studentId,
      toDateTime(dayStart),
      toDateTime(addDays(dayStart, 1)),
      studentId,
      toDateKey(dayStart),
    ],
  )) as
    | {
        student: GrantContext["student"];
        earned_today: number;
        banked: { id: string; amount: number }[];
      }
    | undefined;

  return {
    student: row?.student ?? null,
    earnedToday: row?.earned_today ?? 0,
    banked: (row?.banked ?? []) as { id: string; amount: number }[],
  };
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
export async function grantXP(
  studentId: string,
  baseAmount: number,
  reason: string,
  now: Date = new Date(),
  options: { refType?: string; refId?: string; combo?: boolean; badges?: boolean } = {},
): Promise<XpGrant> {
  // Older overflow is paid before this grant so the queue keeps moving. With
  // nothing banked (the normal case) the context above already has the truth.
  let context = await readGrantContext(studentId, now);
  if (context.banked.length > 0) {
    await releaseBankedXp(studentId, now);
    context = await readGrantContext(studentId, now);
  }
  const { student } = context;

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

  const multiplier = options.combo
    ? xpMultiplier(
        student.streak,
        effectiveComboDays(student.combo_days, student.combo_last_date, now),
      )
    : streakMultiplier(student.streak);
  const scaled = Math.round(Math.max(0, baseAmount) * multiplier);
  const remaining = Math.max(0, DAILY_XP_CAP - context.earnedToday);
  const granted = Math.min(scaled, remaining);

  let totalXp = student.xp;
  if (granted > 0) {
    // The ledger row and the balance move in one statement. The ref is what
    // lets a topic or sheet award be spotted later, so a trigger moved back
    // and forth cannot pay twice.
    const updated = (await runSqlOne<{ xp: number }>(
      `WITH paid AS (
         INSERT INTO xp_events (id, student_id, amount, reason, created_at, ref_type, ref_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         RETURNING 1
       )
       UPDATE students SET xp = xp + ? WHERE id = ?
       RETURNING xp`,
      [
        randomUUID(),
        studentId,
        granted,
        reason,
        toDateTime(now),
        options.refType ?? null,
        options.refId ?? null,
        granted,
        studentId,
      ],
    )) as { xp: number } | undefined;
    totalXp = updated?.xp ?? student.xp + granted;
  }

  if (scaled > granted) {
    await bankXp(studentId, scaled - granted, reason, now, options.refType, options.refId);
  }

  const level = levelFromXp(totalXp);

  if (options.badges !== false) {
    const { ensureBadges } = await import("./badges");
    await ensureBadges(studentId, now);
  }

  // Quest rows for the current period are written on the XP path, so the
  // Arena and Focus boards stay read-only. Dynamic import breaks the cycle.
  const { ensureArenaQuests } = await import("./arena-quests");
  await ensureArenaQuests(studentId, now);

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
}

/**
 * Persists a finished focus session, advances the day-based streak (spending
 * streak freezes to cover missed days when there are enough of them), grants
 * the multiplier-adjusted XP plus one star per ten granted XP, and awards any
 * newly crossed streak milestones.
 */
export async function recordFocusSession(
  studentId: string,
  minutes: number,
  now: Date = new Date(),
): Promise<FocusSessionResult> {
  const safeMinutes = Math.min(240, Math.max(1, Math.round(Number(minutes) || 0)));

  const todayStart = startOfDay(now);

  const prior = (await runSqlOne<{ day: string | null }>(
    "SELECT MAX(substr(started_at, 1, 10)) AS day FROM focus_sessions WHERE student_id = ?",
    [studentId],
  )) as { day: string | null } | undefined;

  const current = (await runSqlOne<{ streak: number; streak_freezes: number }>(
    "SELECT streak, streak_freezes FROM students WHERE id = ?",
    [studentId],
  )) as { streak: number; streak_freezes: number } | undefined;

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
      streak = Math.max(1, current?.streak ?? 1);
    } else if (gap === 1) {
      streak += 1;
    } else {
      const missed = gap - 1;
      if ((current?.streak_freezes ?? 0) >= missed) {
        freezesUsed = missed;
        streak += 1;
      } else {
        streak = 1;
      }
    }
  }

  await runSqlExec(
    `UPDATE students
        SET streak = ?, longest_streak = MAX(longest_streak, ?), streak_freezes = streak_freezes - ?
      WHERE id = ?`,
    [streak, streak, freezesUsed, studentId],
  );

  await runSqlExec(
    "INSERT INTO focus_sessions (id, student_id, minutes, started_at) VALUES (?, ?, ?, ?)",
    [randomUUID(), studentId, safeMinutes, toDateTime(now)],
  );

  if (freezesUsed > 0) {
    await runSqlExec(
      `INSERT INTO xp_events (id, student_id, amount, reason, note, created_at)
       VALUES (?, ?, 0, 'streak_freeze_used', ?, ?)`,
      [
        randomUUID(),
        studentId,
        `${freezesUsed} freeze${freezesUsed === 1 ? "" : "s"} covered ${freezesUsed} missed day${freezesUsed === 1 ? "" : "s"}`,
        toDateTime(now),
      ],
    );
  }

  const grant = await grantXP(
    studentId,
    safeMinutes * XP_PER_FOCUS_MINUTE,
    "focus_session",
    now,
  );

  const sessionStars = await grantXpStars(studentId, grant.granted, now);
  const firstAction = await grantFirstAction(studentId, now);

  const unlocks = await checkStreakAchievements(studentId, now);
  const achievementStars = unlocks.reduce((sum, item) => sum + item.stars, 0);

  const student = (await runSqlOne<{ xp: number; streak: number; longest_streak: number }>(
    "SELECT xp, streak, longest_streak FROM students WHERE id = ?",
    [studentId],
  )) as { xp: number; streak: number; longest_streak: number };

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
}
