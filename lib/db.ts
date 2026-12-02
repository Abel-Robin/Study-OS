import "server-only";

import postgres from "postgres";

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

export async function runSql<T = any>(
  sqlText: string,
  params: unknown[] = [],
): Promise<T[]> {
  const query = toPositional(sqlText);
  const rows = await sql.unsafe(query, params as any);
  return (rows ?? []) as unknown as T[];
}

export async function runSqlOne<T = any>(
  sqlText: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  const rows = await runSql<T>(sqlText, params);
  return rows[0];
}

export async function runSqlExec(
  sqlText: string,
  params: unknown[] = [],
): Promise<void> {
  await runSql(sqlText, params);
}