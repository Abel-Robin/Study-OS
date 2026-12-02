import "server-only";

import { randomUUID } from "node:crypto";
import { runSql, runSqlOne, runSqlExec } from "./db";
import { toDateTime } from "./quests";
import type { AchievementSummary } from "./types";

export const STREAK_MILESTONES: readonly {
  days: number;
  xp: number;
  stars: number;
  tier: string;
  title: string;
  description: string;
}[] = [
  {
    days: 7,
    xp: 25,
    stars: 30,
    tier: "bronze",
    title: "Week One",
    description: "Hold a 7 day study streak.",
  },
  {
    days: 14,
    xp: 50,
    stars: 80,
    tier: "silver",
    title: "Fortnight Focus",
    description: "Hold a 14 day study streak.",
  },
  {
    days: 30,
    xp: 150,
    stars: 200,
    tier: "gold",
    title: "Monthly Momentum",
    description: "Hold a 30 day study streak.",
  },
  {
    days: 60,
    xp: 300,
    stars: 400,
    tier: "platinum",
    title: "Double Month",
    description: "Hold a 60 day study streak.",
  },
  {
    days: 100,
    xp: 750,
    stars: 800,
    tier: "diamond",
    title: "Century Scholar",
    description: "Hold a 100 day study streak.",
  },
];

export function badgeKeyForDays(days: number): string {
  return `streak_${days}`;
}

export interface AchievementUnlock extends AchievementSummary {
  tier: string;
}

/**
 * Awards every streak milestone the student has crossed but not yet unlocked.
 * XP and stars land straight on the students row so the session grant path
 * (which bumps the streak) never runs twice.
 */
export async function checkStreakAchievements(
  studentId: string,
  now: Date = new Date(),
): Promise<AchievementUnlock[]> {
  const student = (await runSqlOne<{ streak: number }>(
    "SELECT streak FROM students WHERE id = ?",
    [studentId],
  )) as { streak: number } | undefined;
  if (!student) return [];

  const ownedRows = (await runSql<{ badge_key: string }>(
    "SELECT badge_key FROM achievements WHERE student_id = ?",
    [studentId],
  )) as { badge_key: string }[];
  const owned = new Set(ownedRows.map((row) => row.badge_key));

    const unlocked: AchievementUnlock[] = [];
    let xpTotal = 0;
    let starsTotal = 0;
    const unlockedAt = toDateTime(now);

    const insertSql = `INSERT INTO achievements
         (id, student_id, badge_key, tier, title, description, xp_awarded, stars_awarded, unlocked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (student_id, badge_key) DO NOTHING
       RETURNING id`;

    for (const milestone of STREAK_MILESTONES) {
      const badgeKey = badgeKeyForDays(milestone.days);
      if (student.streak < milestone.days || owned.has(badgeKey)) continue;

      const result = await runSql(insertSql, [
        randomUUID(),
        studentId,
        badgeKey,
        milestone.tier,
        milestone.title,
        milestone.description,
        milestone.xp,
        milestone.stars,
        unlockedAt,
      ]);

      // Another request already claimed this milestone; it gets no payout.
      if (result.length === 0) continue;

      owned.add(badgeKey);
      xpTotal += milestone.xp;
      starsTotal += milestone.stars;
      unlocked.push({
        key: badgeKey,
        title: milestone.title,
        days: milestone.days,
        xp: milestone.xp,
        stars: milestone.stars,
        tier: milestone.tier,
      });
    }

    if (xpTotal > 0 || starsTotal > 0) {
      await runSqlExec(
        "UPDATE students SET xp = xp + ?, stars_balance = stars_balance + ? WHERE id = ?",
        [xpTotal, starsTotal, studentId],
      );
    }

    return unlocked;
}

export async function getAchievementOverview(studentId: string) {
  const rows = (await runSql(
    "SELECT badge_key, tier, title, description, xp_awarded, stars_awarded, unlocked_at FROM achievements WHERE student_id = ?",
    [studentId],
  )) as {
    badge_key: string;
    tier: string;
    title: string;
    description: string;
    xp_awarded: number;
    stars_awarded: number;
    unlocked_at: string;
  }[];

  const unlockedByKey = new Map(rows.map((row) => [row.badge_key, row]));

  return STREAK_MILESTONES.map((milestone) => {
    const badgeKey = badgeKeyForDays(milestone.days);
    const unlocked = unlockedByKey.get(badgeKey);
    return {
      key: badgeKey,
      title: milestone.title,
      description: milestone.description,
      tier: milestone.tier,
      days: milestone.days,
      xp: milestone.xp,
      stars: milestone.stars,
      unlockedAt: unlocked ? unlocked.unlocked_at : null,
    };
  });
}
