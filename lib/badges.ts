import "server-only";

import { randomUUID } from "node:crypto";
import { grantStarsEntry } from "./award-service";
import { db } from "./db";
import { toDateTime } from "./quests";

export type BadgeTier = "bronze" | "silver" | "gold";

/** Stars paid per badge tier: 15, 40, 100. */
export const BADGE_TIER_STARS: Record<BadgeTier, number> = {
  bronze: 15,
  silver: 40,
  gold: 100,
};

type BadgeMetric =
  | "focusDays"
  | "topicsDone"
  | "minutes"
  | "longestStreak"
  | "bossesDefeated"
  | "sheetsCompleted"
  | "sessions"
  | "lifetimeStars"
  | "nightSessions"
  | "earlySessions"
  | "comebacks";

interface TierDefinition {
  tier: BadgeTier;
  target: number;
}

export interface BadgeTrack {
  key: string;
  name: string;
  description: string;
  metric: BadgeMetric;
  hidden: boolean;
  tiers: readonly TierDefinition[];
}

/**
 * Eight visible tracks with three tiers each, plus three quiet ones that only
 * appear once they are earned.
 */
export const BADGE_TRACKS: readonly BadgeTrack[] = [
  {
    key: "consistency",
    name: "Consistency",
    description: "Different days you studied.",
    metric: "focusDays",
    hidden: false,
    tiers: [
      { tier: "bronze", target: 10 },
      { tier: "silver", target: 30 },
      { tier: "gold", target: 100 },
    ],
  },
  {
    key: "finisher",
    name: "Finisher",
    description: "Topics carried all the way to done.",
    metric: "topicsDone",
    hidden: false,
    tiers: [
      { tier: "bronze", target: 10 },
      { tier: "silver", target: 50 },
      { tier: "gold", target: 150 },
    ],
  },
  {
    key: "deep_work",
    name: "Deep Work",
    description: "Minutes spent in the focus room.",
    metric: "minutes",
    hidden: false,
    tiers: [
      { tier: "bronze", target: 300 },
      { tier: "silver", target: 1500 },
      { tier: "gold", target: 5000 },
    ],
  },
  {
    key: "marathon",
    name: "Marathon",
    description: "Your longest unbroken streak.",
    metric: "longestStreak",
    hidden: false,
    tiers: [
      { tier: "bronze", target: 7 },
      { tier: "silver", target: 21 },
      { tier: "gold", target: 50 },
    ],
  },
  {
    key: "boss_slayer",
    name: "Boss Slayer",
    description: "Bosses taken down.",
    metric: "bossesDefeated",
    hidden: false,
    tiers: [
      { tier: "bronze", target: 1 },
      { tier: "silver", target: 5 },
      { tier: "gold", target: 15 },
    ],
  },
  {
    key: "completionist",
    name: "Completionist",
    description: "Whole sheets finished.",
    metric: "sheetsCompleted",
    hidden: false,
    tiers: [
      { tier: "bronze", target: 1 },
      { tier: "silver", target: 5 },
      { tier: "gold", target: 15 },
    ],
  },
  {
    key: "session_keeper",
    name: "Session Keeper",
    description: "Focus sessions finished.",
    metric: "sessions",
    hidden: false,
    tiers: [
      { tier: "bronze", target: 10 },
      { tier: "silver", target: 50 },
      { tier: "gold", target: 200 },
    ],
  },
  {
    key: "stargazer",
    name: "Stargazer",
    description: "Stars earned over your lifetime.",
    metric: "lifetimeStars",
    hidden: false,
    tiers: [
      { tier: "bronze", target: 100 },
      { tier: "silver", target: 500 },
      { tier: "gold", target: 1500 },
    ],
  },
  {
    key: "night_shift",
    name: "Night Shift",
    description: "Studied after 10pm.",
    metric: "nightSessions",
    hidden: true,
    tiers: [{ tier: "bronze", target: 1 }],
  },
  {
    key: "early_bird",
    name: "Early Bird",
    description: "Studied before 7am.",
    metric: "earlySessions",
    hidden: true,
    tiers: [{ tier: "bronze", target: 1 }],
  },
  {
    key: "comeback",
    name: "Comeback",
    description: "Came back after a week away.",
    metric: "comebacks",
    hidden: true,
    tiers: [{ tier: "bronze", target: 1 }],
  },
] as const;

function comebacks(studentId: string): number {
  const rows = db
    .prepare(
      `SELECT DISTINCT substr(started_at, 1, 10) AS day
         FROM focus_sessions
        WHERE student_id = ?
        ORDER BY day ASC`,
    )
    .all(studentId) as { day: string }[];

  let count = 0;
  for (let index = 1; index < rows.length; index += 1) {
    const previous = new Date(`${rows[index - 1].day}T00:00:00`);
    const current = new Date(`${rows[index].day}T00:00:00`);
    const gap = Math.round((current.getTime() - previous.getTime()) / 86_400_000);
    if (gap >= 7) count += 1;
  }
  return count;
}

function metricValue(studentId: string, metric: BadgeMetric): number {
  switch (metric) {
    case "focusDays": {
      const row = db
        .prepare(
          "SELECT COUNT(DISTINCT substr(started_at, 1, 10)) AS total FROM focus_sessions WHERE student_id = ?",
        )
        .get(studentId) as { total: number };
      return row.total;
    }
    case "topicsDone": {
      const row = db
        .prepare(
          `SELECT COUNT(*) AS total FROM topics t
             JOIN sheets s ON s.id = t.sheet_id
            WHERE s.student_id = ? AND t.status = 'done'`,
        )
        .get(studentId) as { total: number };
      return row.total;
    }
    case "minutes": {
      const row = db
        .prepare(
          "SELECT COALESCE(SUM(minutes), 0) AS total FROM focus_sessions WHERE student_id = ?",
        )
        .get(studentId) as { total: number };
      return row.total;
    }
    case "longestStreak": {
      const row = db
        .prepare("SELECT longest_streak FROM students WHERE id = ?")
        .get(studentId) as { longest_streak: number } | undefined;
      return row?.longest_streak ?? 0;
    }
    case "bossesDefeated": {
      const row = db
        .prepare(
          "SELECT COUNT(*) AS total FROM bosses WHERE student_id = ? AND defeated_at IS NOT NULL",
        )
        .get(studentId) as { total: number };
      return row.total;
    }
    case "sheetsCompleted": {
      const row = db
        .prepare(
          `SELECT COUNT(*) AS total FROM sheets s
            WHERE s.student_id = ?
              AND EXISTS (SELECT 1 FROM topics t WHERE t.sheet_id = s.id)
              AND NOT EXISTS (SELECT 1 FROM topics t WHERE t.sheet_id = s.id AND t.status <> 'done')`,
        )
        .get(studentId) as { total: number };
      return row.total;
    }
    case "sessions": {
      const row = db
        .prepare("SELECT COUNT(*) AS total FROM focus_sessions WHERE student_id = ?")
        .get(studentId) as { total: number };
      return row.total;
    }
    case "lifetimeStars": {
      const row = db
        .prepare(
          "SELECT COALESCE(SUM(amount), 0) AS total FROM star_events WHERE student_id = ? AND amount > 0",
        )
        .get(studentId) as { total: number };
      return row.total;
    }
    case "nightSessions": {
      const row = db
        .prepare(
          `SELECT COUNT(*) AS total FROM focus_sessions
            WHERE student_id = ? AND CAST(substr(started_at, 12, 2) AS INTEGER) >= 22`,
        )
        .get(studentId) as { total: number };
      return row.total;
    }
    case "earlySessions": {
      const row = db
        .prepare(
          `SELECT COUNT(*) AS total FROM focus_sessions
            WHERE student_id = ? AND CAST(substr(started_at, 12, 2) AS INTEGER) < 7`,
        )
        .get(studentId) as { total: number };
      return row.total;
    }
    case "comebacks":
      return comebacks(studentId);
  }
}

/**
 * Old streak badges become the consistency tiers at zero stars, so nobody is
 * paid twice for the same achievement.
 */
function seedLegacyConsistency(studentId: string, unlockedAt: string): void {
  const existing = db
    .prepare(
      "SELECT COUNT(*) AS total FROM achievements WHERE student_id = ? AND badge_key LIKE 'consistency:%'",
    )
    .get(studentId) as { total: number };

  if (existing.total > 0) return;

  const legacy = new Set(
    (
      db
        .prepare(
          "SELECT badge_key FROM achievements WHERE student_id = ? AND badge_key LIKE 'streak_%'",
        )
        .all(studentId) as { badge_key: string }[]
    ).map((row) => row.badge_key),
  );

  const mapping: { badge: string; tier: BadgeTier }[] = [
    { badge: "streak_7", tier: "bronze" },
    { badge: "streak_30", tier: "silver" },
    { badge: "streak_100", tier: "gold" },
  ];

  const track = BADGE_TRACKS.find((item) => item.key === "consistency");
  if (!track) return;

  const insert = db.prepare(
    `INSERT OR IGNORE INTO achievements
       (id, student_id, badge_key, tier, title, description, xp_awarded, stars_awarded, unlocked_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?)`,
  );

  for (const entry of mapping) {
    if (!legacy.has(entry.badge)) continue;
    insert.run(
      randomUUID(),
      studentId,
      `consistency:${entry.tier}`,
      entry.tier,
      `${track.name} · ${entry.tier}`,
      track.description,
      unlockedAt,
    );
  }
}

export interface UnlockedBadge {
  key: string;
  track: string;
  title: string;
  tier: BadgeTier;
  stars: number;
}

/**
 * Opens every badge the student now qualifies for. Safe to call on every page
 * load: an existing `track:tier` row stops a second payout.
 */
export function ensureBadges(studentId: string, now: Date = new Date()): UnlockedBadge[] {
  const run = db.transaction((): UnlockedBadge[] => {
    const unlockedAt = toDateTime(now);
    seedLegacyConsistency(studentId, unlockedAt);

    const owned = new Set(
      (
        db
          .prepare("SELECT badge_key FROM achievements WHERE student_id = ?")
          .all(studentId) as { badge_key: string }[]
      ).map((row) => row.badge_key),
    );

    const values = new Map<BadgeMetric, number>();
    const valueFor = (metric: BadgeMetric): number => {
      const cached = values.get(metric);
      if (cached !== undefined) return cached;
      const value = metricValue(studentId, metric);
      values.set(metric, value);
      return value;
    };

    const insert = db.prepare(
      `INSERT OR IGNORE INTO achievements
         (id, student_id, badge_key, tier, title, description, xp_awarded, stars_awarded, unlocked_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    );

    const unlocked: UnlockedBadge[] = [];

    for (const track of BADGE_TRACKS) {
      const value = valueFor(track.metric);

      for (const tier of track.tiers) {
        const key = `${track.key}:${tier.tier}`;
        if (value < tier.target || owned.has(key)) continue;

        const stars = BADGE_TIER_STARS[tier.tier];
        const result = insert.run(
          randomUUID(),
          studentId,
          key,
          tier.tier,
          `${track.name} · ${tier.tier}`,
          track.description,
          stars,
          unlockedAt,
        );

        // Two page loads can race here. The unique index lets exactly one
        // insert through, and only that one is allowed to pay the stars.
        if (result.changes === 0) continue;

        grantStarsEntry(
          studentId,
          stars,
          `badge:${track.key}`,
          "badge",
          key,
          now,
        );
        owned.add(key);
        unlocked.push({
          key,
          track: track.key,
          title: track.name,
          tier: tier.tier,
          stars,
        });
      }
    }

    return unlocked;
  });

  return run();
}

export interface BadgeTierView {
  tier: BadgeTier;
  target: number;
  unlocked: boolean;
  stars: number;
}

export interface BadgeTrackView {
  key: string;
  name: string;
  description: string;
  hidden: boolean;
  revealed: boolean;
  value: number;
  tiers: BadgeTierView[];
  nextTarget: number | null;
}

export interface TrophyView {
  key: string;
  boss: string;
  sheet: string;
  subject: string;
  acquiredAt: string;
}

export interface BadgeCollection {
  tracks: BadgeTrackView[];
  unlockedCount: number;
  totalCount: number;
  trophies: TrophyView[];
}

export function getBadgeCollection(
  studentId: string,
  now: Date = new Date(),
): BadgeCollection {
  ensureBadges(studentId, now);

  const owned = new Set(
    (
      db
        .prepare("SELECT badge_key FROM achievements WHERE student_id = ?")
        .all(studentId) as { badge_key: string }[]
    ).map((row) => row.badge_key),
  );

  const tracks: BadgeTrackView[] = BADGE_TRACKS.map((track) => {
    const value = metricValue(studentId, track.metric);
    const tiers: BadgeTierView[] = track.tiers.map((tier) => ({
      tier: tier.tier,
      target: tier.target,
      unlocked: owned.has(`${track.key}:${tier.tier}`),
      stars: BADGE_TIER_STARS[tier.tier],
    }));

    const pending = track.tiers.find((tier, index) => !tiers[index].unlocked);

    return {
      key: track.key,
      name: track.name,
      description: track.description,
      hidden: track.hidden,
      revealed: !track.hidden || tiers.some((item) => item.unlocked),
      value,
      tiers,
      nextTarget: pending ? pending.target : null,
    };
  });

  const trophies = db
    .prepare(
      `SELECT i.item_key, i.acquired_at, b.name, s.title, s.subject
         FROM inventory i
         JOIN bosses b ON i.item_key = 'trophy:' || b.id
         LEFT JOIN sheets s ON s.id = b.sheet_id
        WHERE i.student_id = ? AND i.item_key LIKE 'trophy:%'
        ORDER BY i.acquired_at DESC`,
    )
    .all(studentId) as {
    item_key: string;
    acquired_at: string;
    name: string;
    title: string | null;
    subject: string | null;
  }[];

  const totalCount = tracks.reduce((sum, track) => sum + track.tiers.length, 0);
  const unlockedCount = tracks.reduce(
    (sum, track) => sum + track.tiers.filter((tier) => tier.unlocked).length,
    0,
  );

  return {
    tracks,
    unlockedCount,
    totalCount,
    trophies: trophies.map((row) => ({
      key: row.item_key,
      boss: row.name,
      sheet: row.title ?? "Deleted sheet",
      subject: row.subject ?? "—",
      acquiredAt: row.acquired_at,
    })),
  };
}
