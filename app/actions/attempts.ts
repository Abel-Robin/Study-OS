"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { grantFirstAction, grantXP, grantXpStars } from "@/lib/award-service";
import { ensureBadges } from "@/lib/badges";
import { runSql, runSqlOne, runSqlExec } from "@/lib/db";
import { toDateTime } from "@/lib/quests";
import { getStudent, readSessionCookie } from "@/lib/session";

async function currentStudent() {
  const cookieStore = await headers();
  return getStudent(await readSessionCookie(cookieStore.get("cookie")));
}

export interface AttemptResult {
  ok: boolean;
  error?: string;
  field?: string;
}

export async function createAttemptAction(
  _prev: AttemptResult | null,
  formData: FormData,
): Promise<AttemptResult> {
  const student = await currentStudent();
  if (!student) return { ok: false, error: "Not signed in." };

  const sheetId = String(formData.get("sheetId") ?? "");
  const label = String(formData.get("label") ?? "").trim();
  const score = Number(formData.get("score"));
  const outOf = Number(formData.get("outOf"));
  const takenAt = String(formData.get("takenAt") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();

  const sheet = (await runSqlOne<{ id: string }>(
    "SELECT id FROM sheets WHERE id = ? AND student_id = ?",
    [sheetId, student.id],
  )) as { id: string } | undefined;
  if (!sheet) return { ok: false, error: "Sheet not found." };

  if (!label) return { ok: false, error: "Give the paper a name.", field: "label" };
  if (label.length > 60) return { ok: false, error: "Give the paper a name.", field: "label" };
  if (!Number.isFinite(outOf) || outOf <= 0) return { ok: false, error: "The total has to be more than zero.", field: "outOf" };
  if (!Number.isFinite(score) || score < 0) return { ok: false, error: "The score can't be negative.", field: "score" };
  if (score > outOf) return { ok: false, error: "The score can't be more than the total.", field: "score" };

  const today = new Date().toISOString().slice(0, 10);
  const date = takenAt || today;
  if (date > today) return { ok: false, error: "That date is in the future.", field: "takenAt" };

  const attemptId = randomUUID();
  const now = new Date();
  await runSqlExec(
    `INSERT INTO attempts (id, student_id, sheet_id, label, score, out_of, taken_at, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      attemptId,
      student.id,
      sheetId,
      label,
      score,
      outOf,
      date,
      note || null,
      toDateTime(now),
    ],
  );

  // Pay 10 XP once.
  const seen = await runSqlOne<{ seen: number }>(
    "SELECT 1 AS seen FROM xp_events WHERE student_id = ? AND reason = 'attempt_logged' AND ref_id = ? LIMIT 1",
    [student.id, attemptId],
  );
  if (!seen) {
    const grant = await grantXP(student.id, 10, "attempt_logged", now, { refType: "attempt", refId: attemptId });
    await grantXpStars(student.id, grant.granted, now);
    await ensureBadges(student.id, now);
  }
  await grantFirstAction(student.id, now);

  revalidatePath("/");
  revalidatePath("/sheets");
  return { ok: true };
}

export async function updateAttemptAction(
  _prev: AttemptResult | null,
  formData: FormData,
): Promise<AttemptResult> {
  const student = await currentStudent();
  if (!student) return { ok: false, error: "Not signed in." };

  const attemptId = String(formData.get("attemptId") ?? "");
  const label = String(formData.get("label") ?? "").trim();
  const score = Number(formData.get("score"));
  const outOf = Number(formData.get("outOf"));
  const takenAt = String(formData.get("takenAt") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();

  const attempt = (await runSqlOne<{ id: string }>(
    `SELECT a.id FROM attempts a JOIN sheets s ON s.id = a.sheet_id
      WHERE a.id = ? AND s.student_id = ?`,
    [attemptId, student.id],
  )) as { id: string } | undefined;
  if (!attempt) return { ok: false, error: "Attempt not found." };

  if (!label) return { ok: false, error: "Give the paper a name.", field: "label" };
  if (!Number.isFinite(outOf) || outOf <= 0) return { ok: false, error: "The total has to be more than zero.", field: "outOf" };
  if (!Number.isFinite(score) || score < 0) return { ok: false, error: "The score can't be negative.", field: "score" };
  if (score > outOf) return { ok: false, error: "The score can't be more than the total.", field: "score" };

  const today = new Date().toISOString().slice(0, 10);
  const date = takenAt || today;
  if (date > today) return { ok: false, error: "That date is in the future.", field: "takenAt" };

  await runSqlExec(
    `UPDATE attempts SET label = ?, score = ?, out_of = ?, taken_at = ?, note = ? WHERE id = ?`,
    [label, score, outOf, date, note || null, attemptId],
  );

  revalidatePath("/");
  revalidatePath("/sheets");
  return { ok: true };
}

export async function deleteAttemptAction(
  _prev: { ok: boolean; id?: string } | null,
  formData: FormData,
): Promise<{ ok: boolean; id?: string }> {
  const student = await currentStudent();
  if (!student) return { ok: false };
  const attemptId = String(formData.get("attemptId") ?? "");
  const removed = await runSql(
    `DELETE FROM attempts WHERE id = ? AND sheet_id IN (SELECT id FROM sheets WHERE student_id = ?) RETURNING id`,
    [attemptId, student.id],
  );
  if (removed.length === 0) return { ok: false };
  revalidatePath("/");
  revalidatePath("/sheets");
  return { ok: true, id: attemptId };
}