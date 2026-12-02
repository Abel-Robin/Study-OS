import "server-only";

import { checkStreakAchievements } from "./achievements";
import { grantStars, grantXP } from "./award-service";
import { db } from "./db";
import { periodBounds, questPeriodLabel, questTierLabel, toDateTime } from "./quests";
import type {
  AchievementSummary,
  AwardQuestResult,
  QuestDifficulty,
  QuestKind,
  QuestTierView,
  QuestView,
} from "./types";

/**
 * The only values ever interpolated into a quest query. Difficulty and
 * description text travel as bound parameters.
 */
const QUEST_TABLES = {
  daily: "daily_quests",
  weekly: "weekly_quests",
  monthly: "monthly_quests",
  quarterly: "quarterly_quests",
} as const;

const QUEST_KINDS = ["daily", "weekly", "monthly", "quarterly"] as const;

/** Only the daily and weekly tables gained an Arena `quest_key` column. */
function hasQuestKey(kind: QuestKind): kind is "daily" | "weekly" {
  return kind === "daily" || kind === "weekly";
}

type QuestMetric = "sessions" | "focusDays" | "topicsDone" | "sheetsDone";

interface QuestDefinition {
  difficulty: QuestDifficulty;
  description: string;
  target: number;
  rewardXp: number;
  rewardStars: number;
  metric: QuestMetric;
}

const QUEST_DEFINITIONS: Record<QuestKind, readonly QuestDefinition[]> = {
  daily: [
    {
      difficulty: "easy",
      description: "Complete 1 focus session",
      target: 1,
      rewardXp: 10,
      rewardStars: 1,
      metric: "sessions",
    },
    {
      difficulty: "medium",
      description: "Move 3 topics to done",
      target: 3,
      rewardXp: 25,
      rewardStars: 2,
      metric: "topicsDone",
    },
    {
      difficulty: "stretch",
      description: "Complete 1 sheet",
      target: 1,
      rewardXp: 50,
      rewardStars: 3,
      metric: "sheetsDone",
    },
  ],
  weekly: [
    {
      difficulty: "easy",
      description: "Study on 3 focus days",
      target: 3,
      rewardXp: 25,
      rewardStars: 2,
      metric: "focusDays",
    },
    {
      difficulty: "medium",
      description: "Complete 5 focus sessions",
      target: 5,
      rewardXp: 50,
      rewardStars: 3,
      metric: "sessions",
    },
    {
      difficulty: "stretch",
      description: "Complete 10 focus sessions",
      target: 10,
      rewardXp: 75,
      rewardStars: 5,
      metric: "sessions",
    },
  ],
  monthly: [
    {
      difficulty: "easy",
      description: "Study on 10 focus days",
      target: 10,
      rewardXp: 100,
      rewardStars: 5,
      metric: "focusDays",
    },
    {
      difficulty: "medium",
      description: "Complete 20 focus sessions",
      target: 20,
      rewardXp: 200,
      rewardStars: 10,
      metric: "sessions",
    },
    {
      difficulty: "stretch",
      description: "Complete 50 focus sessions",
      target: 50,
      rewardXp: 500,
      rewardStars: 20,
      metric: "sessions",
    },
  ],
  quarterly: [
    {
      difficulty: "easy",
      description: "Study on 30 focus days",
      target: 30,
      rewardXp: 300,
      rewardStars: 15,
      metric: "focusDays",
    },
    {
      difficulty: "medium",
      description: "Complete 60 focus sessions",
      target: 60,
      rewardXp: 600,
      rewardStars: 30,
      metric: "sessions",
    },
    {
      difficulty: "stretch",
      description: "Complete 150 focus sessions",
      target: 150,
      rewardXp: 1500,
      rewardStars: 50,
      metric: "sessions",
    },
  ],
};

interface QuestRow {
  id: string;
  difficulty: QuestDifficulty;
  description: string;
  target: number;
  reward_xp: number;
  reward_stars: number;
  completed: number;
  completed_at: string | null;
}

function metricValue(
  studentId: string,
  metric: QuestMetric,
  start: string,
  end: string,
): number {
  if (metric === "sessions") {
    const row = db
      .prepare(
        "SELECT COUNT(*) AS total FROM focus_sessions WHERE student_id = ? AND started_at >= ? AND started_at < ?",
      )
      .get(studentId, start, end) as { total: number };
    return row.total;
  }

  if (metric === "focusDays") {
    const row = db
      .prepare(
        "SELECT COUNT(DISTINCT substr(started_at, 1, 10)) AS total FROM focus_sessions WHERE student_id = ? AND started_at >= ? AND started_at < ?",
      )
      .get(studentId, start, end) as { total: number };
    return row.total;
  }

  if (metric === "topicsDone") {
    const row = db
      .prepare(
        `SELECT COUNT(*) AS total
           FROM topics t
           JOIN sheets s ON s.id = t.sheet_id
          WHERE s.student_id = ? AND t.status = 'done' AND t.updated_at >= ? AND t.updated_at < ?`,
      )
      .get(studentId, start, end) as { total: number };
    return row.total;
  }

  const row = db
    .prepare(
      `SELECT COUNT(*) AS total
         FROM sheets s
        WHERE s.student_id = ?
          AND EXISTS (SELECT 1 FROM topics t WHERE t.sheet_id = s.id)
          AND NOT EXISTS (SELECT 1 FROM topics t WHERE t.sheet_id = s.id AND t.status <> 'done')
          AND (SELECT MAX(t.updated_at) FROM topics t WHERE t.sheet_id = s.id) >= ?
          AND (SELECT MAX(t.updated_at) FROM topics t WHERE t.sheet_id = s.id) < ?`,
    )
    .get(studentId, start, end) as { total: number };
  return row.total;
}

/** Inserts the deterministic easy/medium/stretch trio for every tier that has no rows yet this period. */
export function ensureQuests(studentId: string, now: Date = new Date()): void {
  const rollForward = db.transaction(() => {
    for (const kind of QUEST_KINDS) {
      const bounds = periodBounds(kind, now);
      const table = QUEST_TABLES[kind];
      // Arena rows share the daily and weekly tables; the monthly and quarterly
      // tables only ever held legacy rows.
      const keyFilter = hasQuestKey(kind) ? " AND quest_key IS NULL" : "";

      // The legacy board counts and creates only its own rows, so the two
      // systems never claim each other's quests.
      const existing = db
        .prepare(
          `SELECT COUNT(*) AS total FROM ${table}
            WHERE student_id = ? AND period_start = ?${keyFilter}`,
        )
        .get(studentId, bounds.start) as { total: number };

      if (existing.total > 0) continue;

      const insert = db.prepare(
        `INSERT OR IGNORE INTO ${table}
           (id, student_id, difficulty, description, target, reward_xp, reward_stars, completed, completed_at, period_start, period_end)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
      );

      for (const definition of QUEST_DEFINITIONS[kind]) {
        insert.run(
          `${studentId}:${kind}:${bounds.startDate}:${definition.difficulty}`,
          studentId,
          definition.difficulty,
          definition.description,
          definition.target,
          definition.rewardXp,
          definition.rewardStars,
          bounds.start,
          bounds.end,
        );
      }
    }
  });

  rollForward();
}

function buildTier(studentId: string, kind: QuestKind, now: Date): QuestTierView {
  const table = QUEST_TABLES[kind];
  const bounds = periodBounds(kind, now);

  const keyFilter = hasQuestKey(kind) ? " AND quest_key IS NULL" : "";

  const rows = db
    .prepare(
      `SELECT id, difficulty, description, target, reward_xp, reward_stars, completed, completed_at
         FROM ${table}
        WHERE student_id = ? AND period_start = ?${keyFilter}
        ORDER BY CASE difficulty WHEN 'easy' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END`,
    )
    .all(studentId, bounds.start) as QuestRow[];

  const metrics = new Map<QuestMetric, number>();
  const progressFor = (metric: QuestMetric): number => {
    const cached = metrics.get(metric);
    if (cached !== undefined) return cached;
    const value = metricValue(studentId, metric, bounds.start, bounds.end);
    metrics.set(metric, value);
    return value;
  };

  const definitions = QUEST_DEFINITIONS[kind];

  const quests: QuestView[] = rows.map((row) => {
    const definition = definitions.find((item) => item.difficulty === row.difficulty);
    const progress = definition ? progressFor(definition.metric) : 0;
    return {
      id: row.id,
      kind,
      difficulty: row.difficulty,
      description: row.description,
      target: row.target,
      progress: Math.min(progress, row.target),
      rewardXp: row.reward_xp,
      rewardStars: row.reward_stars,
      completed: row.completed === 1,
      completedAt: row.completed_at,
    };
  });

  return {
    kind,
    label: questTierLabel(kind),
    periodLabel: questPeriodLabel(kind, now),
    periodStart: bounds.startDate,
    periodEnd: bounds.endDate,
    quests,
  };
}

export function getQuestBoard(studentId: string, now: Date = new Date()): QuestTierView[] {
  ensureQuests(studentId, now);
  return QUEST_KINDS.map((kind) => buildTier(studentId, kind, now));
}

/**
 * One generic completion path for all four tiers. Only the const table map is
 * interpolated into SQL; the claim is guarded by `completed = 0` so repeated
 * clicks can never pay out twice.
 */
export async function awardQuest(
  studentId: string,
  kind: QuestKind,
  difficulty: QuestDifficulty,
  now: Date = new Date(),
): Promise<AwardQuestResult> {
  const table = QUEST_TABLES[kind];
  if (!table) {
    return {
      ok: false,
      reason: "Unknown quest tier.",
      xp: 0,
      stars: 0,
      achievementXp: 0,
      achievementStars: 0,
      achievements: [],
      alreadyCompleted: false,
    };
  }

  ensureQuests(studentId, now);

  const bounds = periodBounds(kind, now);

  interface Reward {
    xp: number;
    stars: number;
    achievementXp: number;
    achievementStars: number;
    achievements: AchievementSummary[];
  }

  const definition = QUEST_DEFINITIONS[kind].find((item) => item.difficulty === difficulty);
  if (!definition) {
    return {
      ok: false,
      reason: "That quest does not exist.",
      xp: 0,
      stars: 0,
      achievementXp: 0,
      achievementStars: 0,
      achievements: [],
      alreadyCompleted: false,
    };
  }

  const run = db.transaction((): Reward | "unfinished" | null => {
    const quest = db
      .prepare(
        `SELECT id, target, reward_xp FROM ${table}
          WHERE student_id = ? AND difficulty = ? AND completed = 0 AND period_start = ?${
            hasQuestKey(kind) ? " AND quest_key IS NULL" : ""
          }
          ORDER BY id LIMIT 1`,
      )
      .get(studentId, difficulty, bounds.start) as
      | { id: string; target: number; reward_xp: number }
      | undefined;

    if (!quest) return null;

    // The reward is earned by the work, not by the click: the same metric the
    // board shows must reach its target before anything is credited.
    const progress = metricValue(studentId, definition.metric, bounds.start, bounds.end);
    if (progress < quest.target) return "unfinished";

    const claim = db
      .prepare(`UPDATE ${table} SET completed = 1, completed_at = ? WHERE id = ? AND completed = 0`)
      .run(toDateTime(now), quest.id);

    if (claim.changes === 0) return null;

    const grant = grantXP(studentId, quest.reward_xp, `quest:${kind}:${difficulty}`, now);
    const questStars = Math.floor(grant.granted / 10);
    if (questStars > 0) grantStars(studentId, questStars);

    const unlocks = checkStreakAchievements(studentId, now);
    const achievementXp = unlocks.reduce((sum, item) => sum + item.xp, 0);
    const achievementStars = unlocks.reduce((sum, item) => sum + item.stars, 0);

    return {
      xp: grant.granted,
      stars: questStars,
      achievementXp,
      achievementStars,
      achievements: unlocks.map(({ key, title, days, xp, stars }) => ({
        key,
        title,
        days,
        xp,
        stars,
      })),
    };
  });

  const reward = run();

  if (reward === "unfinished") {
    return {
      ok: false,
      reason: "That quest is not finished yet — keep going and come back.",
      xp: 0,
      stars: 0,
      achievementXp: 0,
      achievementStars: 0,
      achievements: [],
      alreadyCompleted: false,
    };
  }

  if (!reward) {
    return {
      ok: true,
      reason: null,
      xp: 0,
      stars: 0,
      achievementXp: 0,
      achievementStars: 0,
      achievements: [],
      alreadyCompleted: true,
    };
  }

  return {
    ok: true,
    reason: null,
    xp: reward.xp,
    stars: reward.stars,
    achievementXp: reward.achievementXp,
    achievementStars: reward.achievementStars,
    achievements: reward.achievements,
    alreadyCompleted: false,
  };
}
