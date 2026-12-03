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

  // The topic, its sheet's progress and whether this topic already paid all
  // come back together, so the action does not spend three reads on them.
  const topic = (await runSqlOne<{
    status: TopicStatus;
    sheet_id: string;
    total: number;
    pending: number;
    topic_awarded: boolean;
  }>(
    `SELECT t.status, t.sheet_id,
            (SELECT COUNT(*)::int FROM topics x WHERE x.sheet_id = t.sheet_id) AS total,
            (SELECT COUNT(*)::int FROM topics x WHERE x.sheet_id = t.sheet_id AND x.status <> 'done') AS pending,
            (EXISTS (SELECT 1 FROM xp_events e
                      WHERE e.student_id = ? AND e.ref_type = 'topic' AND e.ref_id = t.id)
             OR EXISTS (SELECT 1 FROM xp_bank b
                      WHERE b.student_id = ? AND b.ref_type = 'topic' AND b.ref_id = t.id)) AS topic_awarded
       FROM topics t
       JOIN sheets s ON s.id = t.sheet_id
      WHERE t.id = ? AND s.student_id = ?`,
    [student.id, student.id, topicId, student.id],
  )) as
    | { status: TopicStatus; sheet_id: string; total: number; pending: number; topic_awarded: boolean }
    | undefined;
  if (!topic) return;

  const wasComplete = topic.total > 0 && topic.pending === 0;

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
    !topic.topic_awarded
  ) {
    const revision = topic.status === "needs_revision";
    const grant = await grantXP(
      student.id,
      revision ? 15 : 10,
      revision ? "topic_revision_done" : "topic_done",
      now,
      // Badges are opened once at the end of the action instead of inside
      // every grant, which saves a full badge scan per payout.
      { refType: "topic", refId: topicId, badges: false },
    );
    await grantXpStars(student.id, grant.granted, now);
  }

  await grantFirstAction(student.id, now);

  const after = (await runSqlOne<{ total: number; pending: number; sheet_awarded: boolean }>(
    `SELECT (SELECT COUNT(*)::int FROM topics WHERE sheet_id = ?) AS total,
            (SELECT COUNT(*)::int FROM topics WHERE sheet_id = ? AND status <> 'done') AS pending,
            (EXISTS (SELECT 1 FROM xp_events e
                      WHERE e.student_id = ? AND e.ref_type = 'sheet' AND e.ref_id = ?)
             OR EXISTS (SELECT 1 FROM xp_bank b
                      WHERE b.student_id = ? AND b.ref_type = 'sheet' AND b.ref_id = ?)) AS sheet_awarded`,
    [topic.sheet_id, topic.sheet_id, student.id, topic.sheet_id, student.id, topic.sheet_id],
  )) as { total: number; pending: number; sheet_awarded: boolean } | undefined;

  const nowComplete = (after?.total ?? 0) > 0 && after?.pending === 0;
  if (!wasComplete && nowComplete && !after?.sheet_awarded) {
    const grant = await grantXP(student.id, 50, "sheet_complete", now, {
      refType: "sheet",
      refId: topic.sheet_id,
      badges: false,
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
