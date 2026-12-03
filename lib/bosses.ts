import "server-only";

import { randomUUID } from "node:crypto";
import { grantStarsEntry, grantXP } from "./award-service";
import { runSql, runSqlOne, runSqlExec, withTransaction } from "./db";
import { BOSS_REVIVAL } from "./gamification";
import { getCurrentSeason } from "./seasons";
import { startOfDay, toDateTime } from "./quests";

/** Curated boss names. */
export const BOSS_NAMES: readonly string[] = [
  "The Blank Page",
  "Margin Notes",
  "The Fog",
  "Last Chapter",
  "The Red Pen",
  "Cold Sweat",
  "Silent Clock",
  "Blank Stare",
  "The Long Night",
  "Second Guess",
  "The Review Pile",
  "Unread Pages",
] as const;

export const BOSS_XP_REWARD = 50;
export const BOSS_STAR_REWARD = 25;

export type BossState = "active" | "defeated" | "revived";

export const BOSS_STATE_LABELS: Record<BossState, string> = {
  active: "Active",
  defeated: "Defeated",
  revived: "Revived",
};

export function bossNameForSheet(sheetId: string): string {
  let hash = 0;
  for (let index = 0; index < sheetId.length; index += 1) {
    hash = (hash * 31 + sheetId.charCodeAt(index)) >>> 0;
  }
  return BOSS_NAMES[hash % BOSS_NAMES.length];
}

interface SheetBossRow {
  sheet_id: string;
  subject: string;
  title: string;
  exam_date: string | null;
  total: number;
  done: number;
  boss_id: string | null;
  boss_name: string | null;
  max_hp: number | null;
  defeated_at: string | null;
  revival_count: number | null;
  revivals_paid_this_season: number | null;
  last_revived_at: string | null;
  last_revival_season: string | null;
  state: string | null;
  trophies: number;
}

async function sheetBossRows(studentId: string): Promise<SheetBossRow[]> {
  return (await runSql<SheetBossRow>(
    `SELECT s.id AS sheet_id, s.subject, s.title, s.exam_date,
            (SELECT COUNT(*) FROM topics t WHERE t.sheet_id = s.id) AS total,
            (SELECT COUNT(*) FROM topics t WHERE t.sheet_id = s.id AND t.status = 'done') AS done,
            b.id AS boss_id, b.name AS boss_name, b.max_hp, b.defeated_at,
            b.revival_count, b.revivals_paid_this_season, b.last_revived_at, b.last_revival_season, b.state,
            (SELECT COUNT(*) FROM inventory i
              WHERE i.student_id = s.student_id
                AND i.item_key = 'trophy:' || b.id) AS trophies
       FROM sheets s
       LEFT JOIN bosses b ON b.sheet_id = s.id
      WHERE s.student_id = ?
      ORDER BY s.created_at DESC`,
    [studentId],
  )) as SheetBossRow[];
}

function daysUntil(examDate: string | null, now: Date): number | null {
  if (!examDate) return null;
  const [year, month, day] = examDate.split("-").map(Number);
  if (!year || !month || !day) return null;
  const exam = new Date(year, month - 1, day);
  return Math.round((exam.getTime() - startOfDay(now).getTime()) / 86_400_000);
}

export async function syncBosses(studentId: string, now: Date = new Date(), sheetId?: string): Promise<void> {
  const rows = (await sheetBossRows(studentId)).filter((row) => !sheetId || row.sheet_id === sheetId);

  // The season number is only needed when a revived boss is paid, so it is
  // fetched on first use instead of on every status change.
  let seasonKey: string | null = null;
  const currentSeasonKey = async (): Promise<string> => {
    seasonKey ??= String((await getCurrentSeason(now)).number);
    return seasonKey;
  };

    await Promise.all(
      rows.map(async (row) => {
      if (row.total === 0) return;

      const maxHp = 100 * row.total;

      // One upsert keeps the row, its hp and its id in a single round trip; it
      // used to be an insert, a select and sometimes an update.
      const boss = (await runSqlOne<{ id: string }>(
        `INSERT INTO bosses
           (id, sheet_id, student_id, name, max_hp, defeated_at, created_at, revival_count, revivals_paid_this_season, state)
         VALUES (?, ?, ?, ?, ?, NULL, ?, 0, 0, 'active')
         ON CONFLICT (sheet_id) DO UPDATE SET max_hp = EXCLUDED.max_hp
         RETURNING id`,
        [randomUUID(), row.sheet_id, studentId, bossNameForSheet(row.sheet_id), maxHp, toDateTime(now)],
      )) as { id: string } | undefined;
      const bossId = boss?.id;
      if (!bossId) return;

      const allDone = row.done >= row.total;
      const revivalCount = row.revival_count ?? 0;
      const revivalsPaid = row.revivals_paid_this_season ?? 0;
      const state = row.state ?? "active";

      if (allDone) {
        if (!row.defeated_at) {
          // The defeat, its trophy and its payout commit together, so a boss is
          // never marked dead without paying the XP and stars it promises.
          await withTransaction(async () => {
            const claim = await runSql(
              "UPDATE bosses SET defeated_at = ?, state = 'defeated' WHERE id = ? AND defeated_at IS NULL RETURNING id",
              [toDateTime(now), bossId],
            );

            if (claim.length === 0) return;

            const trophy = await runSql(
              `INSERT INTO inventory (id, student_id, item_key, acquired_at)
               VALUES (?, ?, ?, ?)
               ON CONFLICT (student_id, item_key) DO NOTHING
               RETURNING id`,
              [randomUUID(), studentId, `trophy:${bossId}`, toDateTime(now)],
            );

            if (trophy.length > 0) {
              await grantXP(studentId, BOSS_XP_REWARD, "boss_defeat", now);
              await grantStarsEntry(studentId, BOSS_STAR_REWARD, "boss_defeat", "boss", bossId, now);
            }
          });
        } else {
          // Revived boss has reached zero again.
          if (state === "revived") {
            let paidThisSeason = revivalsPaid;
            if (row.last_revival_season !== (await currentSeasonKey())) {
              paidThisSeason = 0;
              await runSqlExec("UPDATE bosses SET revivals_paid_this_season = 0, last_revival_season = ? WHERE id = ?", [
                await currentSeasonKey(),
                bossId,
              ]);
            }

            if (paidThisSeason < BOSS_REVIVAL.paidPerSeason) {
              const refId = `${bossId}:${revivalCount}`;
              // The ledger check, the payout and the season counter move as one,
              // so a failure cannot pay the same revival twice or lose a paid one.
              await withTransaction(async () => {
                const seen = await runSqlOne<{ seen: number }>(
                  "SELECT 1 AS seen FROM xp_events WHERE student_id = ? AND reason = 'boss_revived' AND ref_id = ? LIMIT 1",
                  [studentId, refId],
                );
                if (seen) return;

                await grantXP(studentId, BOSS_REVIVAL.rewardXp, "boss_revived", now, {
                  refType: "boss",
                  refId,
                });
                await grantStarsEntry(studentId, BOSS_REVIVAL.rewardStars, "boss_revived", "boss", bossId, now);
                await runSqlExec("UPDATE bosses SET revivals_paid_this_season = revivals_paid_this_season + 1 WHERE id = ?", [bossId]);
              });
            }

            await runSqlExec("UPDATE bosses SET state = 'defeated', defeated_at = COALESCE(defeated_at, ?) WHERE id = ?", [toDateTime(now), bossId]);
          } else {
            await runSqlExec("UPDATE bosses SET state = 'defeated' WHERE id = ?", [bossId]);
          }
        }
      } else if (row.defeated_at) {
        await runSqlExec(
          `UPDATE bosses
              SET defeated_at = NULL,
                  state = 'revived',
                  revival_count = revival_count + 1,
                  last_revived_at = ?,
                  last_revival_season = COALESCE(last_revival_season, ?)
            WHERE id = ?`,
          [toDateTime(now), await currentSeasonKey(), bossId],
        );
      } else {
        await runSqlExec("UPDATE bosses SET state = CASE WHEN state = 'revived' THEN 'revived' ELSE 'active' END WHERE id = ?", [bossId]);
      }
    }),
  );
}

export interface BossBoardItem {
  bossId: string;
  sheetId: string;
  sheetTitle: string;
  subject: string;
  name: string;
  state: BossState;
  maxHp: number;
  hp: number;
  done: number;
  total: number;
  examDate: string | null;
  daysToExam: number | null;
  revivalCount: number;
  revivalsPaid: number;
  practised: boolean;
}

function stateFor(row: SheetBossRow): BossState {
  if (row.state === "revived") return "revived";
  if (row.defeated_at || row.state === "defeated") return "defeated";
  return "active";
}

export async function getBossBoard(studentId: string, now: Date = new Date()): Promise<BossBoardItem[]> {
  return (await sheetBossRows(studentId))
    .filter((row) => row.boss_id !== null && row.total > 0)
    .map((row) => {
      const daysToExam = daysUntil(row.exam_date, now);
      const maxHp = row.max_hp ?? 100 * row.total;
      const done = row.done;
      const total = row.total;
      const notDone = Math.max(0, total - done);
      const hp = Math.max(0, 100 * notDone);
      const revivalsPaid = row.revivals_paid_this_season ?? 0;
      return {
        bossId: row.boss_id as string,
        sheetId: row.sheet_id,
        sheetTitle: row.title,
        subject: row.subject,
        name: row.boss_name ?? bossNameForSheet(row.sheet_id),
        state: stateFor(row),
        maxHp: Math.max(maxHp, 100),
        hp,
        done,
        total,
        examDate: row.exam_date,
        daysToExam,
        revivalCount: row.revival_count ?? 0,
        revivalsPaid,
        practised: revivalsPaid >= BOSS_REVIVAL.paidPerSeason,
      };
    });
}

