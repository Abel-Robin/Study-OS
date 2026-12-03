import "server-only";

import { randomUUID } from "node:crypto";
import {
  comboMultiplier,
  DAILY_XP_CAP,
  effectiveComboDays,
  grantStars,
  levelProgress,
  streakMultiplier,
  xpEarnedToday,
  type LevelProgress,
} from "./award-service";
import { runSql, runSqlOne, runSqlExec, withTransaction } from "./db";
import { addDays, startOfDay, toDateKey, toDateTime } from "./quests";

/** The seven day reward cycle: 5, 5, 10, 10, 15, 15, 30 stars. */
export const DAILY_REWARD_STARS: readonly number[] = [5, 5, 10, 10, 15, 15, 30] as const;

export const REWARD_CYCLE_LENGTH = DAILY_REWARD_STARS.length;

export type RewardDayState = "claimed" | "today" | "upcoming";

export interface RewardDay {
  day: number;
  stars: number;
  state: RewardDayState;
}

export interface DailyRewardView {
  days: RewardDay[];
  cycleDay: number;
  claimable: boolean;
  stars: number;
}

interface ClaimRow {
  claim_date: string;
  cycle_day: number;
}

/**
 * Position in the seven day cycle. A claim today wins; otherwise the cycle
 * continues from yesterday's claim and restarts at day one after a gap.
 */
export async function getDailyReward(studentId: string, now: Date = new Date()): Promise<DailyRewardView> {
  const today = toDateKey(startOfDay(now));
  const yesterday = toDateKey(addDays(startOfDay(now), -1));

  const rows = (await runSql<ClaimRow>(
    "SELECT claim_date, cycle_day FROM daily_claims WHERE student_id = ? ORDER BY claim_date DESC",
    [studentId],
  )) as ClaimRow[];

  const todayRow = rows.find((row) => row.claim_date === today);
  const yesterdayRow = rows.find((row) => row.claim_date === yesterday);

  const cycleDay = todayRow
    ? todayRow.cycle_day
    : yesterdayRow
      ? (yesterdayRow.cycle_day % REWARD_CYCLE_LENGTH) + 1
      : 1;

  const days: RewardDay[] = DAILY_REWARD_STARS.map((stars, index) => {
    const day = index + 1;
    const state: RewardDayState =
      day < cycleDay ? "claimed" : day === cycleDay ? (todayRow ? "claimed" : "today") : "upcoming";
    return { day, stars, state };
  });

  return {
    days,
    cycleDay,
    claimable: !todayRow,
    stars: DAILY_REWARD_STARS[cycleDay - 1] ?? DAILY_REWARD_STARS[0],
  };
}

export interface DailyClaimResult {
  stars: number;
  cycleDay: number;
}

/**
 * Claims today's reward once. The unique (student_id, claim_date) index makes
 * a repeated click a no-op, so stars can never be paid twice in a day, and the
 * claim row and the stars it buys commit together.
 */
export async function claimDailyReward(
  studentId: string,
  now: Date = new Date(),
): Promise<DailyClaimResult | null> {
  const view = await getDailyReward(studentId, now);
  if (!view.claimable) return null;

  return await withTransaction(async () => {
    const inserted = await runSql(
      `INSERT INTO daily_claims
         (id, student_id, claim_date, cycle_day, stars, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (student_id, claim_date) DO NOTHING
       RETURNING id`,
      [
        randomUUID(),
        studentId,
        toDateKey(startOfDay(now)),
        view.cycleDay,
        view.stars,
        toDateTime(now),
      ],
    );

    if (inserted.length === 0) return null;

    await grantStars(studentId, view.stars);
    return { stars: view.stars, cycleDay: view.cycleDay };
  });
}

export interface ActivityDay {
  date: string;
  label: string;
  minutes: number;
}

export interface ArenaSheet {
  id: string;
  subject: string;
  title: string;
  done: number;
  total: number;
}

export interface ArenaOverview {
  progress: LevelProgress;
  prestige: number;
  streak: number;
  longestStreak: number;
  stars: number;
  /** Streak multiplier; the combo applies to quest claims only. */
  multiplier: number;
  comboDays: number;
  comboMultiplier: number;
  todayXp: number;
  dailyCap: number;
  focus: { minutes: number; sessions: number };
  activity: ActivityDay[];
  sheets: ArenaSheet[];
  reward: DailyRewardView;
}

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/**
 * Everything the Arena Home screen renders, all of it read from real rows.
 * Reads only: banked XP is released by the grants that create it, so opening
 * Arena no longer performs a write.
 */
export async function getArenaOverview(studentId: string, now: Date = new Date()): Promise<ArenaOverview | null> {
  const dayStart = startOfDay(now);
  const dayEnd = addDays(dayStart, 1);
  const weekStart = addDays(dayStart, -6);

  const [student, todayFocus, focusRows, sheets, todayXp, reward] = await Promise.all([
    runSqlOne(
      "SELECT xp, streak, longest_streak, stars_balance, prestige_count, combo_days, combo_last_date FROM students WHERE id = ?",
      [studentId],
    ) as Promise<
      | {
          xp: number;
          streak: number;
          longest_streak: number;
          stars_balance: number;
          prestige_count: number;
          combo_days: number;
          combo_last_date: string | null;
        }
      | undefined
    >,
    runSqlOne(
      `SELECT COALESCE(SUM(minutes), 0) AS minutes, COUNT(*) AS sessions
         FROM focus_sessions
        WHERE student_id = ? AND started_at >= ? AND started_at < ?`,
      [studentId, toDateTime(dayStart), toDateTime(dayEnd)],
    ) as Promise<{ minutes: number; sessions: number }>,
    runSql(
      `SELECT substr(started_at, 1, 10) AS day, SUM(minutes) AS minutes
         FROM focus_sessions
        WHERE student_id = ? AND started_at >= ? AND started_at < ?
        GROUP BY day`,
      [studentId, toDateTime(weekStart), toDateTime(dayEnd)],
    ) as Promise<{ day: string; minutes: number }[]>,
    runSql<ArenaSheet>(
      `SELECT s.id, s.subject, s.title,
              COUNT(t.id) AS total,
              COALESCE(SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END), 0) AS done
         FROM sheets s
         LEFT JOIN topics t ON t.sheet_id = s.id
        WHERE s.student_id = ?
        GROUP BY s.id
        ORDER BY s.created_at DESC`,
      [studentId],
    ) as Promise<ArenaSheet[]>,
    xpEarnedToday(studentId, now),
    getDailyReward(studentId, now),
  ]);

  if (!student) return null;

  const minutesByDay = new Map(focusRows.map((row) => [row.day, row.minutes]));
  const activity: ActivityDay[] = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(weekStart, index);
    const key = toDateKey(date);
    return {
      date: key,
      label: WEEKDAY_LABELS[date.getDay()],
      minutes: minutesByDay.get(key) ?? 0,
    };
  });

  const comboDays = effectiveComboDays(student.combo_days, student.combo_last_date, now);

  return {
    progress: levelProgress(student.xp),
    prestige: student.prestige_count,
    streak: student.streak,
    longestStreak: student.longest_streak,
    stars: student.stars_balance,
    multiplier: streakMultiplier(student.streak),
    comboDays,
    comboMultiplier: comboMultiplier(comboDays),
    todayXp,
    dailyCap: DAILY_XP_CAP,
    focus: { minutes: todayFocus.minutes, sessions: todayFocus.sessions },
    activity,
    sheets,
    reward,
  };
}

/**
 * Counts quests that are actually finished but unclaimed, using the same
 * metric rules as the Arena board. One statement, so it can be embedded in a
 * layout query without an extra round trip. Takes the student id three times.
 */
export const CLAIMABLE_QUEST_COUNT_SQL = `
  SELECT COUNT(*) FROM (
    SELECT student_id, quest_key, target, period_start, period_end
      FROM daily_quests WHERE student_id = ? AND completed = 0 AND quest_key IS NOT NULL
    UNION ALL
    SELECT student_id, quest_key, target, period_start, period_end
      FROM weekly_quests WHERE student_id = ? AND completed = 0 AND quest_key IS NOT NULL
    UNION ALL
    SELECT student_id, quest_key, target, period_start, period_end
      FROM monthly_quests WHERE student_id = ? AND completed = 0 AND quest_key IS NOT NULL
  ) q
  WHERE CASE split_part(q.quest_key, ':', 1)
    WHEN 'sessions' THEN (SELECT COUNT(*)::int FROM focus_sessions f
      WHERE f.student_id = q.student_id AND f.started_at >= q.period_start AND f.started_at < q.period_end)
    WHEN 'minutes' THEN (SELECT COALESCE(SUM(f.minutes), 0)::int FROM focus_sessions f
      WHERE f.student_id = q.student_id AND f.started_at >= q.period_start AND f.started_at < q.period_end)
    WHEN 'focusDays' THEN (SELECT COUNT(DISTINCT substr(f.started_at, 1, 10))::int FROM focus_sessions f
      WHERE f.student_id = q.student_id AND f.started_at >= q.period_start AND f.started_at < q.period_end)
    WHEN 'topicsDone' THEN (SELECT COUNT(*)::int FROM topics t JOIN sheets s ON s.id = t.sheet_id
      WHERE s.student_id = q.student_id AND t.status = 'done'
        AND t.updated_at >= q.period_start AND t.updated_at < q.period_end)
    WHEN 'topicsStarted' THEN (SELECT COUNT(*)::int FROM topics t JOIN sheets s ON s.id = t.sheet_id
      WHERE s.student_id = q.student_id AND t.status <> 'not_started'
        AND t.updated_at >= q.period_start AND t.updated_at < q.period_end)
    WHEN 'sheetsTouched' THEN (SELECT COUNT(DISTINCT t.sheet_id)::int FROM topics t JOIN sheets s ON s.id = t.sheet_id
      WHERE s.student_id = q.student_id
        AND t.updated_at >= q.period_start AND t.updated_at < q.period_end)
    WHEN 'sheetsCompleted' THEN (SELECT COUNT(*)::int FROM sheets s
      WHERE s.student_id = q.student_id
        AND EXISTS (SELECT 1 FROM topics t WHERE t.sheet_id = s.id)
        AND NOT EXISTS (SELECT 1 FROM topics t WHERE t.sheet_id = s.id AND t.status <> 'done')
        AND (SELECT MAX(t.updated_at) FROM topics t WHERE t.sheet_id = s.id) >= q.period_start
        AND (SELECT MAX(t.updated_at) FROM topics t WHERE t.sheet_id = s.id) < q.period_end)
  END >= q.target`;
