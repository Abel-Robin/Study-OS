import "server-only";

import { cache } from "react";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { runSqlOne, runSqlExec } from "./db";
import { cachedRead } from "./read-cache";
import { toDateTime } from "./quests";
import { sessionSecret } from "./session-secret";
import type { Student } from "./types";

export const SESSION_COOKIE = "studyos_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

function sign(payload: string): string {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

/** Extracts the signed session value from a raw `Cookie` request header. */
export async function readSessionCookie(
  cookieHeader: string | null | undefined,
): Promise<string> {
  if (!cookieHeader) return "";

  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    const name = part.slice(0, separator).trim();
    if (name !== SESSION_COOKIE) continue;
    return decodeURIComponent(part.slice(separator + 1).trim());
  }

  return "";
}

export async function createSessionCookieValue(studentId: string): Promise<string> {
  const payload = `${studentId}.${Date.now()}`;
  return `${payload}.${sign(payload)}`;
}

function verifySessionCookieValue(cookieValue: string): string | null {
  if (!cookieValue) return null;
  const segments = cookieValue.split(".");
  if (segments.length !== 3) return null;

  const [studentId, issuedAt, signature] = segments;
  if (!studentId || !issuedAt || !signature) return null;

  const expected = sign(`${studentId}.${issuedAt}`);
  const provided = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (provided.length !== expectedBuffer.length) return null;
  if (!timingSafeEqual(provided, expectedBuffer)) return null;

  const age = Date.now() - Number(issuedAt);
  if (!Number.isFinite(age) || age < 0 || age > SESSION_MAX_AGE * 1000) return null;

  return studentId;
}

/** Verifies the signed cookie value without touching the database. */
export function studentIdFromSessionCookieValue(cookieValue: string): string | null {
  return verifySessionCookieValue(cookieValue);
}

/**
 * The student row is read on nearly every page and only changes when that
 * student writes something, which already drops the read cache. Reusing it for
 * a short window keeps navigation from paying a Supabase round trip.
 */
export const getStudent = cache(async (cookieValue: string): Promise<Student | null> => {
  const studentId = verifySessionCookieValue(cookieValue);
  if (!studentId) return null;

  return await cachedRead(`student:${studentId}`, 30_000, async () => {
    const student = (await runSqlOne<Student>("SELECT * FROM students WHERE id = ?", [
      studentId,
    ])) as Student | undefined;
    return student ?? null;
  });
});

/**
 * Quest rows are created on write paths only, so a desk that has never earned
 * XP yet still gets its first board when the student signs in.
 */
async function seedQuestBoard(studentId: string, now: Date): Promise<void> {
  const { ensureArenaQuests } = await import("./arena-quests");
  await ensureArenaQuests(studentId, now);
}

export async function signInStudent(
  displayName: string,
  classLevel: string,
  now: Date = new Date(),
): Promise<Student> {
  const existing = (await runSqlOne<Student>(
    "SELECT * FROM students WHERE lower(display_name) = lower(?) ORDER BY created_at LIMIT 1",
    [displayName],
  )) as Student | undefined;

  if (existing) {
    await runSqlExec("UPDATE students SET class_level = ? WHERE id = ?", [
      classLevel || existing.class_level,
      existing.id,
    ]);
    await seedQuestBoard(existing.id, now);
    return {
      ...existing,
      class_level: classLevel || existing.class_level,
    };
  }

  const student: Student = {
    id: randomUUID(),
    display_name: displayName,
    class_level: classLevel || "Class 12",
    created_at: toDateTime(now),
    xp: 0,
    streak: 0,
    longest_streak: 0,
    stars_balance: 0,
    show_on_leaderboard: 1,
    quiet_mode: 0,
    streak_freezes: 0,
    prestige_count: 0,
    hide_game: 0,
    combo_days: 0,
    combo_last_date: null,
    last_exported_at: null,
  };

  await runSqlExec(
    `INSERT INTO students
       (id, display_name, class_level, created_at, xp, streak, longest_streak, stars_balance, show_on_leaderboard, quiet_mode, streak_freezes)
     VALUES (?, ?, ?, ?, 0, 0, 0, 0, 1, 0, 0)`,
    [student.id, student.display_name, student.class_level, student.created_at],
  );

  await seedQuestBoard(student.id, now);
  return student;
}
