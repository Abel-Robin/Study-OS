import "server-only";

import {
  advanceCombo,
  DAILY_XP_CAP,
  effectiveComboDays,
  grantStarsEntry,
  grantXP,
  xpEarnedToday,
  xpMultiplier,
} from "./award-service";
import { runSql, runSqlOne, runSqlExec, runSqlQuiet, withTransaction } from "./db";
import { invalidateReadCache } from "./read-cache";
import { periodBounds, questPeriodLabel, startOfDay, toDateKey, toDateTime } from "./quests";
import type { QuestDifficulty } from "./types";

export const DAILY_QUEST_XP = 20;
export const DAILY_QUEST_STARS = 5;
export const WEEKLY_QUEST_XP = 75;
export const WEEKLY_QUEST_STARS = 20;
/** Monthly rewards stay under the 300 XP daily cap so a claim can pay in full. */
export const MONTHLY_QUEST_XP = 200;
export const MONTHLY_QUEST_STARS = 40;

export type ArenaQuestKind = "daily" | "weekly" | "monthly";

type QuestMetric =
  | "sessions"
  | "minutes"
  | "focusDays"
  | "topicsDone"
  | "topicsStarted"
  | "sheetsTouched"
  | "sheetsCompleted";

const METRICS: readonly QuestMetric[] = [
  "sessions",
  "minutes",
  "focusDays",
  "topicsDone",
  "topicsStarted",
  "sheetsTouched",
  "sheetsCompleted",
];

interface PoolQuest {
  difficulty: QuestDifficulty;
  description: string;
  target: number;
  metric: QuestMetric;
}

/**
 * The twelve daily quests. Three are drawn per day, one from each difficulty
 * band, so the same date always gives the same three for everyone.
 */
export const DAILY_QUEST_POOL: readonly PoolQuest[] = [
  { difficulty: "easy", description: "Start one focus session", target: 1, metric: "sessions" },
  { difficulty: "easy", description: "Study for 10 focused minutes", target: 10, metric: "minutes" },
  { difficulty: "easy", description: "Move one topic out of not started", target: 1, metric: "topicsStarted" },
  { difficulty: "easy", description: "Finish one topic", target: 1, metric: "topicsDone" },
  { difficulty: "medium", description: "Finish two focus sessions", target: 2, metric: "sessions" },
  { difficulty: "medium", description: "Study for 25 focused minutes", target: 25, metric: "minutes" },
  { difficulty: "medium", description: "Finish three topics", target: 3, metric: "topicsDone" },
  { difficulty: "medium", description: "Touch two different sheets", target: 2, metric: "sheetsTouched" },
  { difficulty: "stretch", description: "Finish three focus sessions", target: 3, metric: "sessions" },
  { difficulty: "stretch", description: "Study for 50 focused minutes", target: 50, metric: "minutes" },
  { difficulty: "stretch", description: "Finish four topics", target: 4, metric: "topicsDone" },
  { difficulty: "stretch", description: "Finish a whole sheet", target: 1, metric: "sheetsCompleted" },
] as const;

/** The same three weeklies every week; nothing rotates and nothing expires red. */
export const WEEKLY_QUEST_POOL: readonly PoolQuest[] = [
  { difficulty: "easy", description: "Study on four different days", target: 4, metric: "focusDays" },
  { difficulty: "medium", description: "Finish eight focus sessions", target: 8, metric: "sessions" },
  { difficulty: "stretch", description: "Finish a whole sheet", target: 1, metric: "sheetsCompleted" },
] as const;

/** The same three monthlies every month: one month's worth of steady work. */
export const MONTHLY_QUEST_POOL: readonly PoolQuest[] = [
  { difficulty: "easy", description: "Study on twelve different days", target: 12, metric: "focusDays" },
  { difficulty: "medium", description: "Finish thirty focus sessions", target: 30, metric: "sessions" },
  { difficulty: "stretch", description: "Finish three whole sheets", target: 3, metric: "sheetsCompleted" },
] as const;

const QUEST_TABLES: Record<ArenaQuestKind, string> = {
  daily: "daily_quests",
  weekly: "weekly_quests",
  monthly: "monthly_quests",
};

const DIFFICULTIES: readonly QuestDifficulty[] = ["easy", "medium", "stretch"];

function hashValue(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** The three quests for a date: one easy, one medium, one stretch, always the same. */
export function dailyQuestsFor(dateKey: string): PoolQuest[] {
  return DIFFICULTIES.map((difficulty) => {
    const band = DAILY_QUEST_POOL.filter((quest) => quest.difficulty === difficulty);
    return band[hashValue(`${dateKey}:${difficulty}`) % band.length];
  });
}

function questKey(quest: PoolQuest): string {
  return `${quest.metric}:${quest.target}`;
}

function metricFor(questKeyValue: string): QuestMetric | null {
  const [metric] = questKeyValue.split(":");
  return METRICS.includes(metric as QuestMetric) ? (metric as QuestMetric) : null;
}

async function metricValue(
  studentId: string,
  metric: QuestMetric,
  start: string,
  end: string,
): Promise<number> {
  switch (metric) {
    case "sessions": {
      const row = (await runSqlOne<{ total: number }>("SELECT COUNT(*) AS total FROM focus_sessions WHERE student_id = ? AND started_at >= ? AND started_at < ?", [studentId, start, end])) as { total: number };
      return row.total;
    }
    case "minutes": {
      const row = (await runSqlOne<{ total: number }>("SELECT COALESCE(SUM(minutes), 0) AS total FROM focus_sessions WHERE student_id = ? AND started_at >= ? AND started_at < ?", [studentId, start, end])) as { total: number };
      return row.total;
    }
    case "focusDays": {
      const row = (await runSqlOne<{ total: number }>("SELECT COUNT(DISTINCT substr(started_at, 1, 10)) AS total FROM focus_sessions WHERE student_id = ? AND started_at >= ? AND started_at < ?", [studentId, start, end])) as { total: number };
      return row.total;
    }
    case "topicsDone":
    case "topicsStarted": {
      const condition = metric === "topicsDone" ? "t.status = 'done'" : "t.status <> 'not_started'";
      const row = (await runSqlOne<{ total: number }>(`SELECT COUNT(*) AS total FROM topics t JOIN sheets s ON s.id = t.sheet_id WHERE s.student_id = ? AND ${condition} AND t.updated_at >= ? AND t.updated_at < ?`, [studentId, start, end])) as { total: number };
      return row.total;
    }
    case "sheetsTouched": {
      const row = (await runSqlOne<{ total: number }>(`SELECT COUNT(DISTINCT t.sheet_id) AS total FROM topics t JOIN sheets s ON s.id = t.sheet_id WHERE s.student_id = ? AND t.updated_at >= ? AND t.updated_at < ?`, [studentId, start, end])) as { total: number };
      return row.total;
    }
    case "sheetsCompleted": {
      const row = (await runSqlOne<{ total: number }>(`SELECT COUNT(*) AS total FROM sheets s WHERE s.student_id = ? AND EXISTS (SELECT 1 FROM topics t WHERE t.sheet_id = s.id) AND NOT EXISTS (SELECT 1 FROM topics t WHERE t.sheet_id = s.id AND t.status <> 'done') AND (SELECT MAX(t.updated_at) FROM topics t WHERE t.sheet_id = s.id) >= ? AND (SELECT MAX(t.updated_at) FROM topics t WHERE t.sheet_id = s.id) < ?`, [studentId, start, end])) as { total: number };
      return row.total;
    }
  }
  return 0;
}

interface QuestRow {
  id: string;
  difficulty: QuestDifficulty;
  description: string;
  target: number;
  reward_xp: number;
  reward_stars: number;
  completed: number;
  completed_at: string | null;
  period_start: string;
  period_end: string;
  quest_key: string;
}

const QUEST_KINDS: readonly ArenaQuestKind[] = ["daily", "weekly", "monthly"];

function poolFor(kind: ArenaQuestKind, now: Date): readonly PoolQuest[] {
  if (kind === "daily") return dailyQuestsFor(toDateKey(startOfDay(now)));
  if (kind === "weekly") return WEEKLY_QUEST_POOL;
  return MONTHLY_QUEST_POOL;
}

const KIND_REWARDS: Record<ArenaQuestKind, { xp: number; stars: number }> = {
  daily: { xp: DAILY_QUEST_XP, stars: DAILY_QUEST_STARS },
  weekly: { xp: WEEKLY_QUEST_XP, stars: WEEKLY_QUEST_STARS },
  monthly: { xp: MONTHLY_QUEST_XP, stars: MONTHLY_QUEST_STARS },
};

const QUEST_COLUMNS = `(id, student_id, difficulty, description, target, reward_xp, reward_stars,
            completed, completed_at, period_start, period_end, quest_key)`;

const QUEST_VALUE_ROW =
  "(?::text, ?::text, ?::text, ?::text, ?::int, ?::int, ?::int, 0, NULL::text, ?::text, ?::text, ?::text)";

/** The INSERT for one period kind, guarded so an existing board is untouched. */
function seedBlock(
  kind: ArenaQuestKind,
  studentId: string,
  now: Date,
): { sql: string; params: unknown[] } {
  const bounds = periodBounds(kind, now);
  const table = QUEST_TABLES[kind];
  const rewards = KIND_REWARDS[kind];
  const quests = poolFor(kind, now);
  const params: unknown[] = [];

  for (const quest of quests) {
    params.push(
      `${studentId}:${kind}:${bounds.startDate}:${quest.metric}:${quest.target}`,
      studentId,
      quest.difficulty,
      quest.description,
      quest.target,
      rewards.xp,
      rewards.stars,
      bounds.start,
      bounds.end,
      questKey(quest),
    );
  }

  params.push(studentId, bounds.start);

  return {
    sql: `INSERT INTO ${table} ${QUEST_COLUMNS}
          SELECT * FROM (VALUES ${quests.map(() => QUEST_VALUE_ROW).join(", ")}) AS v(
            id, student_id, difficulty, description, target, reward_xp, reward_stars,
            completed, completed_at, period_start, period_end, quest_key)
          WHERE NOT EXISTS (
            SELECT 1 FROM ${table}
             WHERE student_id = ?::text AND period_start = ?::text AND quest_key IS NOT NULL)
          ON CONFLICT (id) DO NOTHING
          RETURNING 1`,
    params,
  };
}

/**
 * Writes this period's three dailies, three weeklies and three monthlies if
 * they are missing — all three guarded inserts travel as one statement, so a
 * write pays one round trip instead of three counts plus inserts. Rows without
 * a `quest_key` are the retired fixed quests and are never counted.
 */
export async function ensureArenaQuests(studentId: string, now: Date = new Date()): Promise<void> {

  const [daily, weekly, monthly] = QUEST_KINDS.map((kind) => seedBlock(kind, studentId, now));

  const rows = await runSqlQuiet<{ d: number; w: number; m: number }>(
    `WITH d AS (${daily.sql}), w AS (${weekly.sql}), m AS (${monthly.sql})
     SELECT (SELECT COUNT(*) FROM d)::int AS d,
            (SELECT COUNT(*) FROM w)::int AS w,
            (SELECT COUNT(*) FROM m)::int AS m`,
    [...daily.params, ...weekly.params, ...monthly.params],
  );

  const inserted = (rows[0]?.d ?? 0) + (rows[0]?.w ?? 0) + (rows[0]?.m ?? 0);
  if (inserted > 0) invalidateReadCache();
}

export interface ArenaQuest {
  id: string;
  kind: ArenaQuestKind;
  difficulty: QuestDifficulty;
  description: string;
  target: number;
  progress: number;
  rewardXp: number;
  rewardStars: number;
  completed: boolean;
  claimable: boolean;
}

export interface ArenaQuestBoard {
  daily: ArenaQuest[];
  weekly: ArenaQuest[];
  monthly: ArenaQuest[];
  dailyLabel: string;
  weeklyLabel: string;
  monthlyLabel: string;
  /** XP still allowed by today's cap; anything above it waits for tomorrow. */
  remainingXp: number;
  /** Streak multiplier the claim will be paid at. */
  multiplier: number;
}

async function readQuests(
  studentId: string,
  kind: ArenaQuestKind,
  now: Date,
): Promise<ArenaQuest[]> {
  const bounds = periodBounds(kind, now);
  const table = QUEST_TABLES[kind];

  const rows = (await runSql<QuestRow>(
    `SELECT id, difficulty, description, target, reward_xp, reward_stars, completed,
            completed_at, period_start, period_end, quest_key
       FROM ${table}
      WHERE student_id = ? AND period_start = ? AND quest_key IS NOT NULL
      ORDER BY CASE difficulty WHEN 'easy' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END`,
    [studentId, bounds.start],
  )) as QuestRow[];

  const cache = new Map<QuestMetric, number>();
  const uniqueMetrics = [
    ...new Set(
      rows
        .map((row) => metricFor(row.quest_key))
        .filter((m): m is QuestMetric => m !== null),
    ),
  ];
  await Promise.all(
    uniqueMetrics.map(async (metric) => {
      const value = await metricValue(studentId, metric, bounds.start, bounds.end);
      cache.set(metric, value);
    }),
  );

  const result: ArenaQuest[] = [];

  for (const row of rows) {
    const metric = metricFor(row.quest_key);
    const progress = metric ? (cache.get(metric) ?? 0) : 0;

    const clamped = Math.min(progress, row.target);
    const completed = row.completed === 1;

    result.push({
      id: row.id,
      kind,
      difficulty: row.difficulty,
      description: row.description,
      target: row.target,
      progress: clamped,
      rewardXp: row.reward_xp,
      rewardStars: row.reward_stars,
      completed,
      claimable: !completed && progress >= row.target,
    });
  }

  return result;
}

interface BoardParts {
  student: { streak: number; combo_days: number; combo_last_date: string | null } | undefined;
  daily: ArenaQuest[];
  weekly: ArenaQuest[];
  monthly: ArenaQuest[];
  todayXp: number;
}

async function readBoardParts(studentId: string, now: Date): Promise<BoardParts> {
  const [student, daily, weekly, monthly, todayXp] = await Promise.all([
    runSqlOne<{ streak: number; combo_days: number; combo_last_date: string | null }>(
      "SELECT streak, combo_days, combo_last_date FROM students WHERE id = ?",
      [studentId],
    ),
    readQuests(studentId, "daily", now),
    readQuests(studentId, "weekly", now),
    readQuests(studentId, "monthly", now),
    xpEarnedToday(studentId, now),
  ]);

  return {
    student: student as BoardParts["student"],
    daily,
    weekly,
    monthly,
    todayXp,
  };
}

/**
 * This period's board: three pooled dailies, three fixed weeklies, three
 * monthlies. Normally read-only; when the period has no rows yet (the first
 * visit of a new day, week or month) it seeds them once and reads again, so
 * the board is never empty until XP is earned.
 */
export async function getArenaQuestBoard(
  studentId: string,
  now: Date = new Date(),
): Promise<ArenaQuestBoard> {
  // The seed is one idempotent statement and usually inserts nothing, so it
  // rides along with the read instead of adding a round trip. A new day does
  // one re-read after the rows land.
  const [first, seeded] = await Promise.all([
    readBoardParts(studentId, now),
    ensureArenaQuests(studentId, now).then(
      () => true,
      (error) => {
        // A failed seed shows yesterday's board until it succeeds; it must not
        // take the whole page down.
        console.error("ensureArenaQuests failed", error);
        return false;
      },
    ),
  ]);

  let parts = first;
  if (
    seeded &&
    (parts.daily.length === 0 || parts.weekly.length === 0 || parts.monthly.length === 0)
  ) {
    parts = await readBoardParts(studentId, now);
  }

  const { student, daily, weekly, monthly, todayXp } = parts;

  const comboDays = effectiveComboDays(
    student?.combo_days ?? 0,
    student?.combo_last_date ?? null,
    now,
  );

  const remainingXp = Math.max(0, DAILY_XP_CAP - todayXp);

  return {
    daily,
    weekly,
    monthly,
    dailyLabel: questPeriodLabel("daily", now),
    weeklyLabel: questPeriodLabel("weekly", now),
    monthlyLabel: questPeriodLabel("monthly", now),
    remainingXp,
    multiplier: xpMultiplier(student?.streak ?? 0, comboDays),
  };
}

export interface ClaimQuestResult {
  ok: boolean;
  reason: string | null;
  xp: number;
  stars: number;
  /** XP over today's cap, queued for tomorrow. */
  banked: number;
}

/** What the claim button shows back to the reader. */
export interface ClaimQuestState {
  questId: string;
  ok: boolean;
  reason: string | null;
  xp: number;
  stars: number;
  banked: number;
}

/**
 * Pays a finished quest exactly once. The claim is guarded by `completed = 0`
 * and the row must carry a `quest_key`, so the old fixed quests are inert. The
 * completed flag, the XP grant, the combo and the stars all travel inside one
 * transaction, so an interruption cannot spend a quest without paying it.
 */
export async function claimArenaQuest(
  studentId: string,
  kind: ArenaQuestKind,
  questId: string,
  now: Date = new Date(),
): Promise<ClaimQuestResult> {
  const table = QUEST_TABLES[kind];
  if (!table) return { ok: false, reason: "Unknown quest type.", xp: 0, stars: 0, banked: 0 };

  const row = (await runSqlOne<{
    id: string;
    target: number;
    reward_xp: number;
    reward_stars: number;
    completed: number;
    period_start: string;
    period_end: string;
    quest_key: string;
  }>(
    `SELECT id, target, reward_xp, reward_stars, completed, period_start, period_end, quest_key
       FROM ${table}
      WHERE id = ? AND student_id = ? AND completed = 0 AND quest_key IS NOT NULL`,
    [questId, studentId],
  )) as
    | {
        id: string;
        target: number;
        reward_xp: number;
        reward_stars: number;
        completed: number;
        period_start: string;
        period_end: string;
        quest_key: string;
      }
    | undefined;

  if (!row)
    return { ok: false, reason: "That quest is already claimed.", xp: 0, stars: 0, banked: 0 };

  const metric = metricFor(row.quest_key);
  if (!metric)
    return {
      ok: false,
      reason: "That quest is not one of this period's.",
      xp: 0,
      stars: 0,
      banked: 0,
    };

  const progress = await metricValue(studentId, metric, row.period_start, row.period_end);
  if (progress < row.target) {
    return { ok: false, reason: "That quest is not finished yet.", xp: 0, stars: 0, banked: 0 };
  }

  return await withTransaction(async () => {
    // Re-guarded on the completed flag: a concurrent click that got here first
    // matches no row, so only one claim can pay.
    const updated = await runSql(
      `UPDATE ${table} SET completed = 1, completed_at = ? WHERE id = ? AND completed = 0 RETURNING id`,
      [toDateTime(now), row.id],
    );

    if (updated.length === 0) {
      return { ok: false, reason: "That quest is already claimed.", xp: 0, stars: 0, banked: 0 };
    }

    if (kind === "daily") await advanceCombo(studentId, now);

    const grant = await grantXP(studentId, row.reward_xp, `quest:${kind}`, now, {
      refType: kind,
      refId: row.id,
      combo: true,
      // The claim action opens badges once after the transaction commits.
      badges: false,
    });
    await grantStarsEntry(studentId, row.reward_stars, `quest:${kind}`, kind, row.id, now);

    return {
      ok: true,
      reason: null,
      xp: grant.granted,
      stars: row.reward_stars,
      banked: Math.max(0, grant.scaled - grant.granted),
    };
  });
}
