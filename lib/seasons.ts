import "server-only";

import { randomUUID } from "node:crypto";
import { runSql, runSqlOne, runSqlExec } from "./db";
import { addDays, startOfDay, startOfIsoWeek, toDateKey, toDateTime } from "./quests";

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
export async function getCurrentSeason(now: Date = new Date()): Promise<Season> {
  const number = seasonNumber(now);

  const existing = (await runSqlOne<SeasonRow>(
    "SELECT id, number, name, start_date, end_date FROM seasons WHERE number = ?",
    [number],
  )) as SeasonRow | undefined;

  if (existing) return toSeason(existing);

  const { startDate, endDate } = seasonBounds(number);
  await runSqlExec(
    `INSERT INTO seasons (id, number, name, start_date, end_date)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (number) DO NOTHING`,
    [randomUUID(), number, `Season ${number}`, startDate, endDate],
  );

  const row = (await runSqlOne<SeasonRow>(
    "SELECT id, number, name, start_date, end_date FROM seasons WHERE number = ?",
    [number],
  )) as SeasonRow;

  return toSeason(row);
}

/** Half-open timestamp window covering the whole season. */
export function seasonWindow(season: Season): { from: string; to: string } {
  return {
    from: `${season.startDate} 00:00:00`,
    to: `${toDateKey(addDays(parseDateKey(season.endDate), 1))} 00:00:00`,
  };
}

export async function seasonXpFor(studentId: string, season: Season): Promise<number> {
  const window = seasonWindow(season);
  const row = (await runSqlOne<{ total: number }>(
    `SELECT COALESCE(SUM(amount), 0) AS total
       FROM xp_events
      WHERE student_id = ? AND created_at >= ? AND created_at < ?`,
    [studentId, window.from, window.to],
  )) as { total: number };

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

type ShopCategory = "avatar" | "title" | "frame" | "banner" | "skin";

export interface ShopItemView {
  key: string;
  category: ShopCategory;
  name: string;
  description: string;
  price: number;
  seasonalPrice: number | null;
  discount: boolean;
  tierBadge?: string;
}

const SEASON_TIER_TABLE = "season_tiers";

export async function ensureSeasonTierTable(): Promise<void> {
  await runSqlExec(
    `CREATE TABLE IF NOT EXISTS ${SEASON_TIER_TABLE} (
      student_id TEXT NOT NULL,
      season_id TEXT NOT NULL,
      tier INTEGER NOT NULL,
      reached_at TEXT,
      PRIMARY KEY (student_id, season_id, tier)
    )`,
  );
}

function tierLabel(tier: number): string {
  return `Tier ${tier}`;
}

export async function recordSeasonTier(studentId: string, season: Season, now: Date = new Date()): Promise<void> {
  await ensureSeasonTierTable();

  const xp = await seasonXpFor(studentId, season);
  const progress = seasonProgress(xp);
  const today = toDateTime(startOfDay(now));

  for (let tier = 1; tier <= progress.tier; tier += 1) {
    await runSqlExec(
      `INSERT INTO ${SEASON_TIER_TABLE} (student_id, season_id, tier, reached_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (student_id, season_id, tier) DO NOTHING`,
      [studentId, season.id, tier, today],
    );
  }
}

export interface SeasonOverview {
  season: Season;
  selfXp: number;
  selfTier: number;
  selfIntoTier: number;
  selfProgress: number;
  tiersReached: number;
  seasonLengthDays: number;
  daysLeft: number;
  discountItems: ShopItemView[];
}

export async function getSeasonOverview(
  studentId: string,
  now: Date = new Date(),
): Promise<SeasonOverview | null> {
  const season = await getCurrentSeason(now);
  const xp = await seasonXpFor(studentId, season);
  const progress = seasonProgress(xp);

  await ensureSeasonTierTable();
  await recordSeasonTier(studentId, season, now);

  const tierRow = (await runSqlOne<{ total: number }>(
    `SELECT COUNT(DISTINCT tier) AS total FROM ${SEASON_TIER_TABLE}
     WHERE student_id = ? AND season_id = ?`,
    [studentId, season.id],
  )) as { total: number } | undefined;
  const tiersReached = tierRow?.total ?? 0;

  const start = parseDateKey(season.startDate);
  const end = parseDateKey(season.endDate);
  const seasonLengthDays = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  const daysLeft = Math.max(
    0,
    Math.round((end.getTime() - startOfDay(now).getTime()) / 86_400_000) + 1,
  );

  const discountItems: ShopItemView[] = (() => {
    const items = [
      { key: "theme_dusk", category: "banner" as const, name: "Dusk", description: "A dusk desk theme.", price: 60, seasonalPrice: 50, requiredTier: 6, accent: "#8b5cf6", surface: "#14102a" },
      { key: "frame_ember_seasonal", category: "frame" as const, name: "Ember", description: "An ember avatar frame.", price: 60, seasonalPrice: 50, requiredTier: 8, accent: "#ffb457", surface: "#101a2b" },
      { key: "companion_skin_moth", category: "skin" as const, name: "Moth", description: "A moth companion skin.", price: 90, seasonalPrice: 70, requiredTier: 12, accent: "#a78bfa", surface: "#12101f" },
      { key: "theme_abyss", category: "banner" as const, name: "Abyss", description: "An abyss desk theme.", price: 90, seasonalPrice: 70, requiredTier: 12, accent: "#1e3a8a", surface: "#0a1020" },
      { key: "title_season_scholar", category: "title" as const, name: "Season Scholar", description: "A seasonal title.", price: 120, seasonalPrice: 95, requiredTier: 16, accent: "#fbbf24" },
      { key: "frame_laurel", category: "frame" as const, name: "Laurel", description: "A laurel avatar frame.", price: 160, seasonalPrice: 95, requiredTier: 16, accent: "#34d399", surface: "#0f1a14" },
    ] as const;

    return items
      .filter((item) => item.requiredTier !== null && progress.tier >= item.requiredTier)
      .map((item) => ({
        key: item.key,
        category: item.category,
        name: item.name,
        description: item.description,
        price: item.price,
        seasonalPrice: item.seasonalPrice,
        discount: true,
        tierBadge: tierLabel(item.requiredTier!),
      }));
  })();

  return {
    season,
    selfXp: xp,
    selfTier: progress.tier,
    selfIntoTier: progress.intoTier,
    selfProgress: progress.progress,
    tiersReached,
    seasonLengthDays,
    daysLeft,
    discountItems,
  };
}
