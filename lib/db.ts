import "server-only";

import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  class_level TEXT NOT NULL DEFAULT 'Class 12',
  created_at TEXT NOT NULL,
  xp INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  longest_streak INTEGER NOT NULL DEFAULT 0,
  stars_balance INTEGER NOT NULL DEFAULT 0,
  show_on_leaderboard INTEGER NOT NULL DEFAULT 1,
  quiet_mode INTEGER NOT NULL DEFAULT 0,
  streak_freezes INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sheets (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  title TEXT NOT NULL,
  exam_date TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS topics (
  id TEXT PRIMARY KEY,
  sheet_id TEXT NOT NULL REFERENCES sheets(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'needs_revision', 'done')),
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS focus_sessions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  minutes INTEGER NOT NULL,
  started_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS xp_events (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS daily_quests (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'stretch')),
  description TEXT NOT NULL,
  target INTEGER NOT NULL,
  reward_xp INTEGER NOT NULL,
  reward_stars INTEGER NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS weekly_quests (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'stretch')),
  description TEXT NOT NULL,
  target INTEGER NOT NULL,
  reward_xp INTEGER NOT NULL,
  reward_stars INTEGER NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS monthly_quests (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'stretch')),
  description TEXT NOT NULL,
  target INTEGER NOT NULL,
  reward_xp INTEGER NOT NULL,
  reward_stars INTEGER NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS quarterly_quests (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'stretch')),
  description TEXT NOT NULL,
  target INTEGER NOT NULL,
  reward_xp INTEGER NOT NULL,
  reward_stars INTEGER NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS achievements (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  badge_key TEXT NOT NULL,
  tier TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  xp_awarded INTEGER NOT NULL,
  stars_awarded INTEGER NOT NULL,
  unlocked_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS star_events (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL,
  ref_type TEXT,
  ref_id TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS inventory (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  acquired_at TEXT NOT NULL,
  UNIQUE (student_id, item_key)
);
CREATE TABLE IF NOT EXISTS equipped (
  student_id TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  avatar_key TEXT,
  title_key TEXT,
  frame_key TEXT,
  banner_key TEXT,
  companion_skin TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bosses (
  id TEXT PRIMARY KEY,
  sheet_id TEXT NOT NULL UNIQUE REFERENCES sheets(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  max_hp INTEGER NOT NULL,
  defeated_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS daily_claims (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  claim_date TEXT NOT NULL,
  cycle_day INTEGER NOT NULL,
  stars INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (student_id, claim_date)
);
CREATE TABLE IF NOT EXISTS companions (
  student_id TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  skin TEXT NOT NULL DEFAULT 'ember',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS group_members (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (group_id, student_id)
);
CREATE TABLE IF NOT EXISTS group_messages (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS group_raids (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  week_start TEXT NOT NULL,
  target INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (group_id, week_start)
);
CREATE TABLE IF NOT EXISTS raid_contributions (
  raid_id TEXT NOT NULL REFERENCES group_raids(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  topics INTEGER NOT NULL DEFAULT 0,
  claimed_at TEXT,
  PRIMARY KEY (raid_id, student_id)
);
CREATE TABLE IF NOT EXISTS duels (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  challenger_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  opponent_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'completed', 'declined', 'cancelled')),
  start_date TEXT,
  end_date TEXT,
  created_at TEXT NOT NULL,
  settled_at TEXT
);
CREATE TABLE IF NOT EXISTS seasons (
  id TEXT PRIMARY KEY,
  number INTEGER NOT NULL UNIQUE,
  name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS season_progress (
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  season_id TEXT NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  season_xp INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (student_id, season_id)
);
CREATE TABLE IF NOT EXISTS prestige_events (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  xp_before INTEGER NOT NULL,
  stars_spent INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  undone_at TEXT
);
CREATE TABLE IF NOT EXISTS xp_bank (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  available_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  ref_type TEXT,
  ref_id TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT
);
`;

/**
 * Columns added to pre-existing tables. Kept separate from SCHEMA so databases
 * created before the Arena layer pick them up without losing any rows.
 */
const ADDITIVE_COLUMNS: readonly { table: string; column: string; ddl: string }[] = [
  { table: "students", column: "prestige_count", ddl: "INTEGER NOT NULL DEFAULT 0" },
  { table: "students", column: "combo_days", ddl: "INTEGER NOT NULL DEFAULT 0" },
  { table: "students", column: "combo_last_date", ddl: "TEXT" },
  { table: "students", column: "hide_game", ddl: "INTEGER NOT NULL DEFAULT 0" },
  { table: "xp_events", column: "kind", ddl: "TEXT" },
  { table: "xp_events", column: "base_amount", ddl: "INTEGER" },
  { table: "xp_events", column: "multiplier", ddl: "REAL" },
  { table: "xp_events", column: "ref_type", ddl: "TEXT" },
  { table: "xp_events", column: "ref_id", ddl: "TEXT" },
  { table: "xp_events", column: "note", ddl: "TEXT" },
  { table: "daily_quests", column: "quest_key", ddl: "TEXT" },
  { table: "weekly_quests", column: "quest_key", ddl: "TEXT" },
  { table: "monthly_quests", column: "quest_key", ddl: "TEXT" },
];

const INDEXES = `
CREATE INDEX IF NOT EXISTS idx_xp_events_student_time ON xp_events(student_id, created_at);
CREATE INDEX IF NOT EXISTS idx_xp_events_student_ref ON xp_events(student_id, ref_type, ref_id);
CREATE INDEX IF NOT EXISTS idx_star_events_student_time ON star_events(student_id, created_at);
CREATE INDEX IF NOT EXISTS idx_star_events_student_ref ON star_events(student_id, ref_type, ref_id);
CREATE INDEX IF NOT EXISTS idx_focus_sessions_student_time ON focus_sessions(student_id, started_at);
CREATE INDEX IF NOT EXISTS idx_group_messages_group_time ON group_messages(group_id, created_at);
CREATE INDEX IF NOT EXISTS idx_group_members_student ON group_members(student_id);
CREATE INDEX IF NOT EXISTS idx_xp_bank_student_due ON xp_bank(student_id, available_date, paid_at);
CREATE INDEX IF NOT EXISTS idx_prestige_events_student ON prestige_events(student_id, created_at);
`;

/**
 * One achievements row per badge per student. Older databases may carry a
 * duplicate from a double page load, so dedupe before the unique index goes
 * on; after that the database itself refuses the second insert.
 */
function ensureAchievementUniqueness(connection: Database.Database): void {
  const existing = connection
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_achievements_student_badge'",
    )
    .get();

  if (existing) return;

  connection.exec(
    `DELETE FROM achievements
      WHERE rowid NOT IN (SELECT MIN(rowid) FROM achievements GROUP BY student_id, badge_key)`,
  );
  connection.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_achievements_student_badge ON achievements(student_id, badge_key)",
  );
}

function applyAdditiveColumns(connection: Database.Database): void {
  for (const { table, column, ddl } of ADDITIVE_COLUMNS) {
    const columns = connection.prepare(`PRAGMA table_info(${table})`).all() as {
      name: string;
    }[];
    if (columns.some((entry) => entry.name === column)) continue;
    connection.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  }
}

function createConnection() {
  const databasePath =
    process.env.STUDY_OS_DB ?? path.join(process.cwd(), "data", "study-os.db");
  mkdirSync(path.dirname(databasePath), { recursive: true });

  const connection = new Database(databasePath);
  connection.pragma("journal_mode = WAL");
  connection.pragma("foreign_keys = ON");
  connection.exec(SCHEMA);
  applyAdditiveColumns(connection);
  ensureAchievementUniqueness(connection);
  connection.exec(INDEXES);
  return connection;
}

type Connection = ReturnType<typeof createConnection>;

const globalForDb = globalThis as unknown as { studyOsDb?: Connection };

const db: Connection = globalForDb.studyOsDb ?? createConnection();
globalForDb.studyOsDb = db;

export { db };
