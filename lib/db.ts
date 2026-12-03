import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import postgres from "postgres";
import { invalidateReadCache } from "./read-cache";

const connectionString = process.env.STUDY_OS_DB;

if (!connectionString) {
  throw new Error("Missing STUDY_OS_DB environment variable");
}

// Persist the pool on globalThis so Next.js dev/server workers reuse warm
// TCP/TLS connections instead of opening a new ~1.5s TLS handshake per query.
const globalForPg = globalThis as unknown as {
  __pgPool?: ReturnType<typeof postgres>;
};

export const sql =
  globalForPg.__pgPool ??
  postgres(connectionString, {
    ssl: "require",
    max: 15,
    prepare: false,
    idle_timeout: 60,
    connect_timeout: 10,
    max_lifetime: 60 * 30,
  });

globalForPg.__pgPool = sql;

export const db = sql;

function toPositional(sqlText: string): string {
  let i = 0;
  return sqlText.replace(/\?/g, () => `$${++i}`);
}

/** A pooled connection inside an open transaction. */
interface TxConnection {
  unsafe: (query: string, params?: any[]) => Promise<any[]>;
}

/**
 * The transaction statements should run on, when the caller is inside
 * `withTransaction`. Held in async context rather than passed as a parameter,
 * so the nested award helpers (grantXP, ensureBadges, …) join the transaction
 * without every signature growing a runner argument.
 */
const activeTx = new AsyncLocalStorage<TxConnection>();

async function exec(sqlText: string, params: unknown[]): Promise<any[]> {
  const tx = activeTx.getStore();
  const query = toPositional(sqlText);
  const rows = tx ? await tx.unsafe(query, params) : await sql.unsafe(query, params as any);
  return (rows ?? []) as any[];
}

/**
 * Runs `fn` on one pooled connection between BEGIN and COMMIT, so every
 * statement it issues — including the award helpers it calls — commits or
 * rolls back as a unit. Read cache entries are dropped once the transaction
 * ends; a rollback changed nothing, so that extra clear only costs a refill.
 *
 * Not re-entrant: nothing nests transactions, and a second BEGIN on the same
 * connection would fail.
 */
export async function withTransaction<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await sql.begin((tx) => activeTx.run(tx as unknown as TxConnection, fn));
  } finally {
    invalidateReadCache();
  }
}

// Statements that change data drop every cached read, so the render that
// follows a Server Action always sees the write it just made.
const WRITE_PATTERN = /^\s*(insert|update|delete|truncate)\b/i;

export async function runSql<T = any>(
  sqlText: string,
  params: unknown[] = [],
): Promise<T[]> {
  const rows = await exec(sqlText, params);
  // Inside a transaction the commit clears the cache instead, so a reader
  // never caches the uncommitted rows this statement wrote.
  if (!activeTx.getStore() && WRITE_PATTERN.test(sqlText)) invalidateReadCache();
  return rows as T[];
}

export async function runSqlOne<T = any>(
  sqlText: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  const rows = await runSql<T>(sqlText, params);
  return rows[0];
}

/**
 * Runs a statement without dropping the read cache. Only for writes that
 * decide themselves whether anything changed (e.g. idempotent seeding).
 */
export async function runSqlQuiet<T = any>(
  sqlText: string,
  params: unknown[] = [],
): Promise<T[]> {
  return (await exec(sqlText, params)) as T[];
}

export async function runSqlExec(
  sqlText: string,
  params: unknown[] = [],
): Promise<void> {
  await runSql(sqlText, params);
}