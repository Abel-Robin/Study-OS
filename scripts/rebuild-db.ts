/**
 * Applies the current schema to the Study OS database: creates missing tables,
 * adds missing columns and indexes, and de-duplicates badge rows. Safe to run
 * against a database with real work in it; it never drops or rewrites rows
 * beyond that dedupe. Stop the dev server first if you can.
 *
 *   npm run db:rebuild
 *   STUDY_OS_DB=/path/to/other.db npm run db:rebuild
 */
import Database from "better-sqlite3";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { applySchema } from "../lib/schema.ts";

const databasePath =
  process.env.STUDY_OS_DB ?? path.join(process.cwd(), "data", "study-os.db");
const existed = existsSync(databasePath);

mkdirSync(path.dirname(databasePath), { recursive: true });

const db = new Database(databasePath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.transaction(() => applySchema(db))();

const tables = db
  .prepare("SELECT COUNT(*) AS total FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
  .get() as { total: number };
const students = db.prepare("SELECT COUNT(*) AS total FROM students").get() as { total: number };

console.log(
  `${existed ? "Rebuilt" : "Created"} ${databasePath}: ${tables.total} tables, ${students.total} student${students.total === 1 ? "" : "s"} kept.`,
);

db.close();
