import "server-only";

import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { applyAdditiveColumns, ensureAchievementUniqueness, INDEXES, SCHEMA } from "./schema";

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
