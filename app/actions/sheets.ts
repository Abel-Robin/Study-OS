"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { grantFirstAction, grantXP, grantXpStars } from "@/lib/award-service";
import { ensureBadges } from "@/lib/badges";
import { syncBosses } from "@/lib/bosses";
import { runSql, runSqlOne, runSqlExec } from "@/lib/db";
import { toDateTime } from "@/lib/quests";
import { getStudent, readSessionCookie } from "@/lib/session";
import type { TopicStatus } from "@/lib/types";

const TOPIC_STATUSES: readonly TopicStatus[] = [
  "not_started",
  "in_progress",
  "needs_revision",
  "done",
];

async function countTopics(sheetId: string): Promise<{ total: number; pending: number }> {
  const rows = (await runSql<{ total: number; pending: number }>(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN status <> 'done' THEN 1 ELSE 0 END), 0) AS pending
       FROM topics
      WHERE sheet_id = ?`,
    [sheetId],
  )) as { total: number; pending: number }[];
  return rows[0] ?? { total: 0, pending: 0 };
}

/** A topic or sheet pays its XP once, even if it is moved back and forth. */
async function alreadyAwarded(studentId: string, refType: string, refId: string): Promise<boolean> {
  const rows = (await runSql<{ seen: number }>(
    `SELECT 1 AS seen FROM xp_events WHERE student_id = ? AND ref_type = ? AND ref_id = ?
     UNION ALL
     SELECT 1 AS seen FROM xp_bank WHERE student_id = ? AND ref_type = ? AND ref_id = ?
     LIMIT 1`,
    [studentId, refType, refId, studentId, refType, refId],
  )) as { seen: number }[];

  return Boolean(rows[0]);
}

async function currentStudent() {
  const cookieStore = await headers();
  return getStudent(await readSessionCookie(cookieStore.get("cookie")));
}

export async function createSheetAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const subject = String(formData.get("subject") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const examDate = String(formData.get("examDate") ?? "").trim();

  if (!subject || !title) return;

  await runSqlExec(
    "INSERT INTO sheets (id, student_id, subject, title, exam_date, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [randomUUID(), student.id, subject, title, examDate || null, toDateTime(new Date())],
  );

  revalidatePath("/");
}
export async function addTopicAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const sheetId = String(formData.get("sheetId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!sheetId || !title) return;

  const sheet = (await runSqlOne<{ id: string }>(
    "SELECT id FROM sheets WHERE id = ? AND student_id = ?",
    [sheetId, student.id],
  )) as { id: string } | undefined;
  if (!sheet) return;

  const topicId = randomUUID();
  const now = new Date();

  await runSqlExec(
    "INSERT INTO topics (id, sheet_id, title, status, updated_at) VALUES (?, ?, ?, 'not_started', ?)",
    [topicId, sheet.id, title, toDateTime(now)],
  );

  await runSqlExec(
    `INSERT INTO flashcards
       (id, student_id, sheet_id, topic_id, front, back, box, due_at, last_reviewed_at, review_count, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, NULL, 0, ?)`,
    [randomUUID(), student.id, sheet.id, topicId, title, "", toDateTime(now), toDateTime(now)],
  );

  revalidatePath("/");
}
export async function updateTopicStatusAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const topicId = String(formData.get("topicId") ?? "");
  const status = String(formData.get("status") ?? "") as TopicStatus;
  if (!topicId || !TOPIC_STATUSES.includes(status)) return;

  const now = new Date();

  const topic = (await runSqlOne<{ status: TopicStatus; sheet_id: string }>(
    `SELECT t.status AS status, t.sheet_id AS sheet_id
       FROM topics t
       JOIN sheets s ON s.id = t.sheet_id
      WHERE t.id = ? AND s.student_id = ?`,
    [topicId, student.id],
  )) as { status: TopicStatus; sheet_id: string } | undefined;
  if (!topic) return;

  const before = await countTopics(topic.sheet_id);
  const wasComplete = before.total > 0 && before.pending === 0;

  const updated = await runSql(
    `UPDATE topics
        SET status = ?, updated_at = ?
      WHERE id = ?
        AND sheet_id IN (SELECT id FROM sheets WHERE student_id = ?)
      RETURNING id`,
    [status, toDateTime(now), topicId, student.id],
  );
  if (updated.length === 0) return;

  if (
    status === "done" &&
    topic.status !== "done" &&
    !(await alreadyAwarded(student.id, "topic", topicId))
  ) {
    const revision = topic.status === "needs_revision";
    const grant = await grantXP(
      student.id,
      revision ? 15 : 10,
      revision ? "topic_revision_done" : "topic_done",
      now,
      { refType: "topic", refId: topicId },
    );
    await grantXpStars(student.id, grant.granted, now);
  }

  await grantFirstAction(student.id, now);

  const after = await countTopics(topic.sheet_id);
  const nowComplete = after.total > 0 && after.pending === 0;
  if (
    !wasComplete &&
    nowComplete &&
    !(await alreadyAwarded(student.id, "sheet", topic.sheet_id))
  ) {
    const grant = await grantXP(student.id, 50, "sheet_complete", now, {
      refType: "sheet",
      refId: topic.sheet_id,
    });
    await grantXpStars(student.id, grant.granted, now);
  }

      await syncBosses(student.id, now, topic.sheet_id);
      await ensureBadges(student.id, now);

  revalidatePath("/");
  revalidatePath("/arena");
  revalidatePath("/arena/progress");
  revalidatePath("/focus");
}

/**
 * Removes a whole sheet once the exam is over. Topics, its boss and any stars
 * it earned as a trophy go with it through the schema's cascades; the XP it
 * already paid out stays on the ledger.
 */
export async function deleteSheetAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const sheetId = String(formData.get("sheetId") ?? "");
  if (!sheetId) return;

  await runSqlExec(
    `DELETE FROM inventory
      WHERE student_id = ?
        AND item_key IN (SELECT 'trophy:' || id FROM bosses WHERE sheet_id = ?)`,
    [student.id, sheetId],
  );

  await runSqlExec("DELETE FROM sheets WHERE id = ? AND student_id = ?", [sheetId, student.id]);

  revalidatePath("/");
  revalidatePath("/sheets");
  revalidatePath("/arena");
}
export async function deleteTopicAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const topicId = String(formData.get("topicId") ?? "");
  if (!topicId) return;

  await runSqlExec("DELETE FROM flashcards WHERE topic_id = ? AND student_id = ?", [topicId, student.id]);

  await runSqlExec(
    "DELETE FROM topics WHERE id = ? AND sheet_id IN (SELECT id FROM sheets WHERE student_id = ?)",
    [topicId, student.id],
  );

  revalidatePath("/");
}
