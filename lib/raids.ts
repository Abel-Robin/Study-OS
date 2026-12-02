import "server-only";

import { randomUUID } from "node:crypto";
import { grantStarsEntry, grantXP } from "./award-service";
import { runSql, runSqlOne, runSqlExec } from "./db";
import { RAID } from "./gamification";
import { addDays, startOfIsoWeek, toDateKey, toDateTime } from "./quests";

export interface RaidContribution {
  studentId: string;
  name: string;
  topics: number;
  claimed: boolean;
  isSelf: boolean;
}

export interface RaidView {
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
  target: number;
}

function weekWindow(now: Date): { start: Date; end: Date; key: string } {
  const start = startOfIsoWeek(now);
  return { start, end: addDays(start, 7), key: toDateKey(start) };
}

/**
 * One raid per group per week. The goal is five finished topics per current
 * member, so it grows when someone joins; an existing row is re-priced.
 */
async function ensureRaid(groupId: string, now: Date): Promise<RaidRow> {
  const week = weekWindow(now);
  const members = (await runSqlOne<{ total: number }>(
    "SELECT COUNT(*) AS total FROM group_members WHERE group_id = ?",
    [groupId],
  )) as { total: number };
  const target = RAID.topicsPerMember * Math.max(1, members.total);

  await runSqlExec(
    `INSERT INTO group_raids (id, group_id, week_start, target, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (group_id, week_start) DO NOTHING`,
    [randomUUID(), groupId, week.key, target, toDateTime(now)],
  );

  const raid = (await runSqlOne<RaidRow>(
    "SELECT id, target FROM group_raids WHERE group_id = ? AND week_start = ?",
    [groupId, week.key],
  )) as RaidRow;

  if (raid.target !== target) {
    await runSqlExec("UPDATE group_raids SET target = ? WHERE id = ?", [target, raid.id]);
    raid.target = target;
  }

  return raid;
}

async function contributionsFor(
  groupId: string,
  raidId: string,
  studentId: string,
  now: Date,
): Promise<RaidContribution[]> {
  const week = weekWindow(now);

  const rows = (await runSql(
    `SELECT st.id AS student_id, st.display_name, COUNT(t.id) AS topics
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
    [toDateTime(week.start), toDateTime(week.end), groupId],
  )) as {
    student_id: string;
    display_name: string;
    topics: number;
  }[];

  const claimedRows = (await runSql<{ student_id: string }>(
    "SELECT student_id FROM raid_contributions WHERE raid_id = ? AND claimed_at IS NOT NULL",
    [raidId],
  )) as { student_id: string }[];
  const claimed = new Set(claimedRows.map((row) => row.student_id));

  return rows.map((row) => ({
    studentId: row.student_id,
    name: row.display_name,
    topics: row.topics,
    claimed: claimed.has(row.student_id),
    isSelf: row.student_id === studentId,
  }));
}

async function raidSnapshot(groupId: string, raid: RaidRow, studentId: string, now: Date) {
  const contributions = await contributionsFor(groupId, raid.id, studentId, now);
  return {
    contributions,
    progress: contributions.reduce((sum, row) => sum + row.topics, 0),
    mine: contributions.find((row) => row.isSelf),
  };
}

export async function getGroupRaid(
  groupId: string,
  studentId: string,
  now: Date = new Date(),
): Promise<RaidView> {
  const raid = await ensureRaid(groupId, now);
  const { contributions, progress, mine } = await raidSnapshot(groupId, raid, studentId, now);

  return {
    target: raid.target,
    progress,
    complete: progress >= raid.target,
    myTopics: mine?.topics ?? 0,
    myClaimed: mine?.claimed ?? false,
    canClaim: progress >= raid.target && (mine?.topics ?? 0) > 0 && !(mine?.claimed ?? false),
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
export async function claimRaidReward(
  studentId: string,
  groupId: string,
  now: Date = new Date(),
): Promise<RaidClaimResult> {
  const refused = (reason: string): RaidClaimResult => ({ ok: false, reason, xp: 0, stars: 0 });

  const member = (await runSqlOne<{ ok: number }>(
    "SELECT 1 AS ok FROM group_members WHERE group_id = ? AND student_id = ?",
    [groupId, studentId],
  )) as { ok: number } | undefined;
  if (!member) return refused("You are not in that group.");

  const raid = await ensureRaid(groupId, now);
  const { progress, mine } = await raidSnapshot(groupId, raid, studentId, now);

  if (progress < raid.target) return refused("The raid is not finished yet.");
  if (!mine || mine.topics === 0) return refused("Finish a topic this week to share the reward.");

  const inserted = await runSql(
    `INSERT INTO raid_contributions (raid_id, student_id, topics, claimed_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (raid_id, student_id) DO NOTHING
     RETURNING raid_id`,
    [raid.id, studentId, mine.topics, toDateTime(now)],
  );

  if (inserted.length === 0) return refused("You already claimed this raid.");

  const grant = await grantXP(studentId, RAID.rewardXp, "raid", now, {
    refType: "raid",
    refId: raid.id,
  });
  await grantStarsEntry(studentId, RAID.rewardStars, "raid", "raid", raid.id, now);

  return { ok: true, reason: null, xp: grant.granted, stars: RAID.rewardStars };
}
