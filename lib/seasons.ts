import "server-only";

import { randomUUID } from "node:crypto";
import { db } from "./db";
import { addDays, startOfIsoWeek, toDateKey } from "./quests";

/** Eight weeks a season, twenty tiers of 250 season XP. */
export const SEASON_WEEKS = 8;
export const SEASON_TIER_XP = 250;
export const SEASON_TIERS = 20;

/** Monday 5 January 2026 is the first day of season one. */
const SEASON_ONE_START = new Date(2026, 0, 5);

export interface Season {
  id: string;
  number: number;
  name: string;
  startDate: string;
  endDate: string;
}

export interface SeasonProgress {
  xp: number;
  tier: number;
  intoTier: number;
  nextTierXp: number;
  progress: number;
}

interface SeasonRow {
  id: string;
  number: number;
  name: string;
  start_date: string;
  end_date: string;
}

function parseDateKey(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function seasonNumber(now: Date): number {
  const weeks = Math.round(
    (startOfIsoWeek(now).getTime() - SEASON_ONE_START.getTime()) / (7 * 86_400_000),
  );
  if (weeks < 0) return 1;
  return Math.floor(weeks / SEASON_WEEKS) + 1;
}

export function seasonBounds(number: number): { startDate: string; endDate: string } {
  const start = addDays(SEASON_ONE_START, (number - 1) * SEASON_WEEKS * 7);
  const end = addDays(start, SEASON_WEEKS * 7 - 1);
  return { startDate: toDateKey(start), endDate: toDateKey(end) };
}

function toSeason(row: SeasonRow): Season {
  return {
    id: row.id,
    number: row.number,
    name: row.name,
    startDate: row.start_date,
    endDate: row.end_date,
  };
}

/**
 * The season containing `now`, created on first read. Numbering comes from the
 * calendar rather than a counter, so the same date always maps to the same
 * season even on a database that has never seen one.
 */
export function getCurrentSeason(now: Date = new Date()): Season {
  const number = seasonNumber(now);

  const existing = db
    .prepare("SELECT id, number, name, start_date, end_date FROM seasons WHERE number = ?")
    .get(number) as SeasonRow | undefined;

  if (existing) return toSeason(existing);

  const { startDate, endDate } = seasonBounds(number);
  db.prepare(
    `INSERT OR IGNORE INTO seasons (id, number, name, start_date, end_date)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(randomUUID(), number, `Season ${number}`, startDate, endDate);

  const row = db
    .prepare("SELECT id, number, name, start_date, end_date FROM seasons WHERE number = ?")
    .get(number) as SeasonRow;

  return toSeason(row);
}

/** Half-open timestamp window covering the whole season. */
export function seasonWindow(season: Season): { from: string; to: string } {
  return {
    from: `${season.startDate} 00:00:00`,
    to: `${toDateKey(addDays(parseDateKey(season.endDate), 1))} 00:00:00`,
  };
}

export function seasonXpFor(studentId: string, season: Season): number {
  const window = seasonWindow(season);
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS total
         FROM xp_events
        WHERE student_id = ? AND created_at >= ? AND created_at < ?`,
    )
    .get(studentId, window.from, window.to) as { total: number };

  return Math.max(0, row.total);
}

export function seasonProgress(xp: number): SeasonProgress {
  const safeXp = Math.max(0, Math.floor(xp));
  const tier = Math.min(SEASON_TIERS, Math.floor(safeXp / SEASON_TIER_XP));
  const intoTier = tier >= SEASON_TIERS ? 0 : safeXp - tier * SEASON_TIER_XP;

  return {
    xp: safeXp,
    tier,
    intoTier,
    nextTierXp: SEASON_TIER_XP,
    progress:
      tier >= SEASON_TIERS ? 1 : Math.min(1, intoTier / SEASON_TIER_XP),
  };
}
