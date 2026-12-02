import "server-only";

import { randomUUID } from "node:crypto";
import { grantStarsEntry, grantXP } from "./award-service";
import { db } from "./db";
import { addDays, startOfIsoWeek, toDateKey, toDateTime } from "./quests";

/** One weekly group goal, counted in finished topics. */
export const RAID_TARGET = 15;
export const RAID_REWARD_XP = 40;
export const RAID_REWARD_STARS = 20;

export interface RaidContribution {
  studentId: string;
  name: string;
  topics: number;
  claimed: boolean;
  isSelf: boolean;
}

export interface RaidView {
  id: string;
  weekStart: string;
  target: number;
  progress: number;
  complete: boolean;
  myTopics: number;
  myClaimed: boolean;
  canClaim: boolean;
  contributions: RaidContribution[];
}

interface RaidRow {
  id: string;
  week_start: string;
  target: number;
}

function currentWeek(now: Date): { start: Date; end: Date; key: string } {
  const start = startOfIsoWeek(now);
  return { start, end: addDays(start, 7), key: toDateKey(start) };
}

/** Every group has one raid per week; opening the page creates it once. */
function ensureRaid(groupId: string, now: Date): RaidRow {
  const week = currentWeek(now);

  db.prepare(
    `INSERT OR IGNORE INTO group_raids (id, group_id, week_start, target, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(randomUUID(), groupId, week.key, RAID_TARGET, toDateTime(now));

  return db
    .prepare("SELECT id, week_start, target FROM group_raids WHERE group_id = ? AND week_start = ?")
    .get(groupId, week.key) as RaidRow;
}

interface ContributionRow {
  student_id: string;
  display_name: string;
  topics: number;
}

function contributionsFor(groupId: string, raidId: string, now: Date): RaidContribution[] {
  const week = currentWeek(now);

  const rows = db
    .prepare(
      `SELECT st.id AS student_id, st.display_name,
              COUNT(t.id) AS topics
         FROM group_members gm
         JOIN students st ON st.id = gm.student_id
         LEFT JOIN sheets sh ON sh.student_id = gm.student_id
         LEFT JOIN topics t
                ON t.sheet_id = sh.id
               AND t.status = 'done'
               AND t.updated_at >= ?
               AND t.updated_at < ?
        WHERE gm.group_id = ?
        GROUP BY st.id
        ORDER BY topics DESC, st.display_name COLLATE NOCASE`,
    )
    .all(toDateTime(week.start), toDateTime(week.end), groupId) as ContributionRow[];

  const claimed = new Set(
    (
      db
        .prepare("SELECT student_id FROM raid_contributions WHERE raid_id = ? AND claimed_at IS NOT NULL")
        .all(raidId) as { student_id: string }[]
    ).map((row) => row.student_id),
  );

  return rows.map((row) => ({
    studentId: row.student_id,
    name: row.display_name,
    topics: row.topics,
    claimed: claimed.has(row.student_id),
    isSelf: false,
  }));
}

export function getGroupRaid(
  groupId: string,
  studentId: string,
  now: Date = new Date(),
): RaidView {
  const raid = ensureRaid(groupId, now);
  const contributions = contributionsFor(groupId, raid.id, now).map((row) => ({
    ...row,
    isSelf: row.studentId === studentId,
  }));

  const progress = contributions.reduce((sum, row) => sum + row.topics, 0);
  const mine = contributions.find((row) => row.isSelf);
  const complete = progress >= raid.target;

  return {
    id: raid.id,
    weekStart: raid.week_start,
    target: raid.target,
    progress,
    complete,
    myTopics: mine?.topics ?? 0,
    myClaimed: mine?.claimed ?? false,
    canClaim: complete && (mine?.topics ?? 0) > 0 && !(mine?.claimed ?? false),
    contributions,
  };
}

export interface RaidClaimResult {
  ok: boolean;
  reason: string | null;
  xp: number;
  stars: number;
}

/**
 * Pays a member who helped finish this week's raid. The contribution row is the
 * receipt: the conditional insert means only one claim can ever succeed.
 */
export function claimRaidReward(
  studentId: string,
  groupId: string,
  now: Date = new Date(),
): RaidClaimResult {
  const refused = (reason: string): RaidClaimResult => ({ ok: false, reason, xp: 0, stars: 0 });

  const member = db
    .prepare("SELECT 1 AS ok FROM group_members WHERE group_id = ? AND student_id = ?")
    .get(groupId, studentId) as { ok: number } | undefined;
  if (!member) return refused("You are not in that group.");

  const raid = ensureRaid(groupId, now);
  const contributions = contributionsFor(groupId, raid.id, now);
  const total = contributions.reduce((sum, row) => sum + row.topics, 0);
  const mine = contributions.find((row) => row.studentId === studentId);

  if (total < raid.target) return refused("The raid is not finished yet.");
  if (!mine || mine.topics === 0) return refused("Finish a topic this week to share the reward.");

  const run = db.transaction((): RaidClaimResult => {
    const receipt = db
      .prepare(
        `INSERT OR IGNORE INTO raid_contributions (raid_id, student_id, topics, claimed_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(raid.id, studentId, mine.topics, toDateTime(now));

    if (receipt.changes === 0) return refused("You already claimed this raid.");

    const grant = grantXP(studentId, RAID_REWARD_XP, "raid", now, "raid", raid.id);
    grantStarsEntry(studentId, RAID_REWARD_STARS, "raid", "raid", raid.id, now);

    return { ok: true, reason: null, xp: grant.granted, stars: RAID_REWARD_STARS };
  });

  return run();
}
