import "server-only";

import { randomUUID } from "node:crypto";
import { grantStarsEntry, grantXP } from "./award-service";
import { runSql, runSqlOne, runSqlExec } from "./db";
import { addDays, startOfDay, startOfIsoWeek, toDateKey, toDateTime } from "./quests";
import {
  getCurrentSeason,
  seasonProgress,
  seasonXpFor,
  type Season,
  type SeasonProgress,
} from "./seasons";

export interface RankRow {
  studentId: string;
  name: string;
  xp: number;
  isSelf: boolean;
  hidden: boolean;
  /** Null while the student has hidden themselves from group boards. */
  rank: number | null;
}

export interface GroupBoard {
  groupId: string;
  groupName: string;
  memberCount: number;
  members: { id: string; name: string }[];
  top: RankRow[];
  pinned: RankRow | null;
}

interface MemberXpRow {
  id: string;
  display_name: string;
  show_on_leaderboard: number;
  xp: number;
}

function parseDateKey(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

async function sumXp(studentId: string, from: string, to: string): Promise<number> {
  const row = (await runSqlOne<{ total: number }>(
    `SELECT COALESCE(SUM(amount), 0) AS total
       FROM xp_events
      WHERE student_id = ? AND created_at >= ? AND created_at < ?`,
    [studentId, from, to],
  )) as { total: number };

  return Math.max(0, row.total);
}

/**
 * Ranks only members who show themselves. A hidden member keeps their own row
 * on their own screen, but it carries no place and never reaches anyone else.
 * The top five are shown in place order; your own row is pinned underneath
 * whenever it is not already in that five.
 */
function toBoard(
  rows: MemberXpRow[],
  selfId: string,
): { top: RankRow[]; pinned: RankRow | null } {
  let place = 0;

  const ranked: RankRow[] = rows.map((row) => {
    const hidden = row.show_on_leaderboard === 0;
    return {
      studentId: row.id,
      name: row.display_name,
      xp: row.xp,
      isSelf: row.id === selfId,
      hidden,
      rank: hidden ? null : ++place,
    };
  });

  const top = ranked.filter((row) => row.rank !== null).slice(0, 5);
  const self = ranked.find((row) => row.isSelf) ?? null;
  const pinned = self && !top.some((row) => row.isSelf) ? self : null;

  return { top, pinned };
}

const MEMBER_XP_QUERY = `
  SELECT s.id, s.display_name, s.show_on_leaderboard,
         COALESCE((
           SELECT SUM(e.amount) FROM xp_events e
            WHERE e.student_id = s.id AND e.created_at >= ? AND e.created_at < ?
         ), 0) AS xp
    FROM group_members gm
    JOIN students s ON s.id = gm.student_id
   WHERE gm.group_id = ?
   ORDER BY xp DESC, s.display_name COLLATE NOCASE`;

/** This week's XP inside each of the student's groups. */
export async function getGroupBoards(studentId: string, now: Date = new Date()): Promise<GroupBoard[]> {
  const weekStart = startOfIsoWeek(now);
  const from = `${toDateKey(weekStart)} 00:00:00`;
  const to = `${toDateKey(addDays(weekStart, 7))} 00:00:00`;

  const groups = (await runSql<{ id: string; name: string; member_count: number }>(
    `SELECT g.id, g.name,
            (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id) AS member_count
       FROM groups g
       JOIN group_members me ON me.group_id = g.id AND me.student_id = ?
      ORDER BY g.created_at`,
    [studentId],
  )) as { id: string; name: string; member_count: number }[];

  return await Promise.all(groups.map(async (group) => {
    const rows = (await runSql<MemberXpRow>(MEMBER_XP_QUERY, [from, to, group.id])) as MemberXpRow[];
    const { top, pinned } = toBoard(rows, studentId);

    return {
      groupId: group.id,
      groupName: group.name,
      memberCount: group.member_count,
      members: rows.map((row) => ({ id: row.id, name: row.display_name })),
      top,
      pinned,
    };
  }));
}

export interface SeasonStandings {
  season: Season;
  selfXp: number;
  selfProgress: SeasonProgress;
  top: RankRow[];
  pinned: RankRow | null;
}

/** Season XP across everyone in the student's groups, with the same privacy rule. */
export async function getSeasonStandings(
  studentId: string,
  now: Date = new Date(),
): Promise<SeasonStandings> {
  const season = await getCurrentSeason(now);
  const selfXp = await seasonXpFor(studentId, season);

  const members = (await runSql<{ id: string; display_name: string; show_on_leaderboard: number }>(
    `SELECT DISTINCT s.id, s.display_name, s.show_on_leaderboard
       FROM students s
      WHERE s.id IN (
        SELECT gm.student_id FROM group_members gm
         WHERE gm.group_id IN (
           SELECT group_id FROM group_members WHERE student_id = ?
         )
      )`,
    [studentId],
  )) as { id: string; display_name: string; show_on_leaderboard: number }[];

  const rows: MemberXpRow[] = await Promise.all(
    members.map(async (member) => ({
      id: member.id,
      display_name: member.display_name,
      show_on_leaderboard: member.show_on_leaderboard,
      xp: await seasonXpFor(member.id, season),
    })),
  );
  rows.sort(
    (a, b) => b.xp - a.xp || a.display_name.localeCompare(b.display_name, "en", { sensitivity: "base" }),
  );

  const { top, pinned } = toBoard(rows, studentId);

  return {
    season,
    selfXp,
    selfProgress: seasonProgress(selfXp),
    top,
    pinned,
  };
}

export type DuelStatus = "pending" | "active" | "completed" | "declined" | "cancelled";
export type DuelOutcome = DuelStatus | "live" | "win" | "loss" | "tie";

export interface DuelView {
  id: string;
  groupId: string;
  groupName: string;
  challengerName: string;
  opponentName: string;
  isChallenger: boolean;
  status: DuelStatus;
  startDate: string | null;
  endDate: string | null;
  myXp: number;
  theirXp: number;
  outcome: DuelOutcome;
  createdAt: string;
}

interface DuelRow {
  id: string;
  group_id: string;
  challenger_id: string;
  opponent_id: string;
  status: DuelStatus;
  start_date: string | null;
  end_date: string | null;
  created_at: string;
  group_name: string;
  challenger_name: string;
  opponent_name: string;
}

export const DUEL_DAYS = 7;
export const DUEL_REWARD_XP = 30;
export const DUEL_REWARD_STARS = 30;

function duelWindow(startDate: string, endDate: string): { from: string; to: string } {
  return {
    from: `${startDate} 00:00:00`,
    to: `${toDateKey(addDays(parseDateKey(endDate), 1))} 00:00:00`,
  };
}

const DUEL_QUERY = `
  SELECT d.id, d.group_id, d.challenger_id, d.opponent_id, d.status,
         d.start_date, d.end_date, d.created_at,
         g.name AS group_name,
         c.display_name AS challenger_name,
         o.display_name AS opponent_name
    FROM duels d
    JOIN groups g ON g.id = d.group_id
    JOIN students c ON c.id = d.challenger_id
    JOIN students o ON o.id = d.opponent_id
   WHERE d.challenger_id = ? OR d.opponent_id = ?
   ORDER BY d.created_at DESC
   LIMIT 20`;

/** The student's duels, newest first, with each side's XP in the duel window. */
export async function getMyDuels(studentId: string, now: Date = new Date()): Promise<DuelView[]> {
  void now;
  const rows = (await runSql<DuelRow>(DUEL_QUERY, [studentId, studentId])) as DuelRow[];

  return await Promise.all(rows.map(async (row) => {
    const isChallenger = row.challenger_id === studentId;
    const mine = isChallenger ? row.challenger_id : row.opponent_id;
    const theirs = isChallenger ? row.opponent_id : row.challenger_id;

    let myXp = 0;
    let theirXp = 0;

    if (row.start_date && row.end_date) {
      const window = duelWindow(row.start_date, row.end_date);
      myXp = await sumXp(mine, window.from, window.to);
      theirXp = await sumXp(theirs, window.from, window.to);
    }

    let outcome: DuelOutcome = row.status;
    if (row.status === "active") {
      outcome = "live";
    } else if (row.status === "completed") {
      outcome = myXp === theirXp ? "tie" : myXp > theirXp ? "win" : "loss";
    }

    return {
      id: row.id,
      groupId: row.group_id,
      groupName: row.group_name,
      challengerName: row.challenger_name,
      opponentName: row.opponent_name,
      isChallenger,
      status: row.status,
      startDate: row.start_date,
      endDate: row.end_date,
      myXp,
      theirXp,
      outcome,
      createdAt: row.created_at,
    };
  }));
}

async function payDuelWinner(duelId: string, winnerId: string, now: Date): Promise<void> {
  await grantXP(winnerId, DUEL_REWARD_XP, "duel_win", now);
  await grantStarsEntry(winnerId, DUEL_REWARD_STARS, "duel_win", "duel", duelId, now);
}

/**
 * Settles duels whose window has closed. The conditional update is the receipt:
 * only the caller that flips the row pays the winner, so a page that is loaded
 * twice can never pay twice. A level duel pays nobody.
 */
export async function settleDueDuels(now: Date = new Date()): Promise<number> {
  const today = toDateKey(startOfDay(now));

  const due = (await runSql<{
    id: string;
    challenger_id: string;
    opponent_id: string;
    start_date: string;
    end_date: string;
  }>(
    `SELECT id, challenger_id, opponent_id, start_date, end_date
       FROM duels
      WHERE status = 'active' AND settled_at IS NULL
        AND end_date IS NOT NULL AND end_date < ?`,
    [today],
  )) as {
    id: string;
    challenger_id: string;
    opponent_id: string;
    start_date: string;
    end_date: string;
  }[];

  let settled = 0;

  for (const duel of due) {
    const window = duelWindow(duel.start_date, duel.end_date);
    const challengerXp = await sumXp(duel.challenger_id, window.from, window.to);
    const opponentXp = await sumXp(duel.opponent_id, window.from, window.to);

    const updated = await runSql(
      `UPDATE duels SET status = 'completed', settled_at = ?
        WHERE id = ? AND status = 'active' AND settled_at IS NULL
        RETURNING id`,
      [toDateTime(now), duel.id],
    );

    if (updated.length === 0) continue;

    if (challengerXp !== opponentXp) {
      await payDuelWinner(
        duel.id,
        challengerXp > opponentXp ? duel.challenger_id : duel.opponent_id,
        now,
      );
    }

    settled += 1;
  }

  return settled;
}

export interface DuelResult {
  ok: boolean;
  reason: string | null;
}

/** Opens a seven day XP duel between two members of the same group. */
export async function createDuel(
  studentId: string,
  groupId: string,
  opponentId: string,
  now: Date = new Date(),
): Promise<DuelResult> {
  void now;
  if (!groupId || !opponentId) return { ok: false, reason: "Pick someone to duel." };
  if (studentId === opponentId) return { ok: false, reason: "Pick someone else." };

  const member = await runSqlOne<{ ok: number }>(
    "SELECT 1 AS ok FROM group_members WHERE group_id = ? AND student_id = ?",
    [groupId, studentId],
  );
  const opponent = await runSqlOne<{ ok: number }>(
    "SELECT 1 AS ok FROM group_members WHERE group_id = ? AND student_id = ?",
    [groupId, opponentId],
  );

  if (!member || !opponent) {
    return { ok: false, reason: "Both of you need to be in that group." };
  }

  const open = await runSqlOne<{ ok: number }>(
    `SELECT 1 AS ok FROM duels
      WHERE group_id = ? AND status IN ('pending', 'active')
        AND ((challenger_id = ? AND opponent_id = ?)
          OR (challenger_id = ? AND opponent_id = ?))`,
    [groupId, studentId, opponentId, opponentId, studentId],
  );

  if (open) return { ok: false, reason: "You already have a duel open with them." };

  await runSqlExec(
    `INSERT INTO duels
       (id, group_id, challenger_id, opponent_id, status, created_at)
     VALUES (?, ?, ?, ?, 'pending', ?)`,
    [randomUUID(), groupId, studentId, opponentId, toDateTime(now)],
  );

  return { ok: true, reason: null };
}

/** The opponent accepts or declines a pending invite. */
export async function respondToDuel(
  studentId: string,
  duelId: string,
  accept: boolean,
  now: Date = new Date(),
): Promise<DuelResult> {
  const duel = (await runSqlOne<{ opponent_id: string; status: DuelStatus }>(
    "SELECT opponent_id, status FROM duels WHERE id = ?",
    [duelId],
  )) as { opponent_id: string; status: DuelStatus } | undefined;

  if (!duel || duel.opponent_id !== studentId) {
    return { ok: false, reason: "That invite is not yours to answer." };
  }
  if (duel.status !== "pending") {
    return { ok: false, reason: "That invite has already been answered." };
  }

  if (!accept) {
    await runSqlExec("UPDATE duels SET status = 'declined' WHERE id = ?", [duelId]);
    return { ok: true, reason: null };
  }

  const start = startOfDay(now);
  const end = addDays(start, DUEL_DAYS - 1);

  await runSqlExec(
    `UPDATE duels SET status = 'active', start_date = ?, end_date = ?
      WHERE id = ? AND status = 'pending'`,
    [toDateKey(start), toDateKey(end), duelId],
  );

  return { ok: true, reason: null };
}
