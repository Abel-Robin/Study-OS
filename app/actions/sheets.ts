"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { grantFirstAction, grantXP, grantXpStars } from "@/lib/award-service";
import { syncBosses } from "@/lib/bosses";
import { db } from "@/lib/db";
import { toDateTime } from "@/lib/quests";
import { getStudent, readSessionCookie } from "@/lib/session";
import type { TopicStatus } from "@/lib/types";

const TOPIC_STATUSES: readonly TopicStatus[] = [
  "not_started",
  "in_progress",
  "needs_revision",
  "done",
];

function countTopics(sheetId: string): { total: number; pending: number } {
  return db
    .prepare(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN status <> 'done' THEN 1 ELSE 0 END), 0) AS pending
         FROM topics
        WHERE sheet_id = ?`,
    )
    .get(sheetId) as { total: number; pending: number };
}

/** A topic or sheet pays its XP once, even if it is moved back and forth. */
function alreadyAwarded(studentId: string, refType: string, refId: string): boolean {
  const row = db
    .prepare(
      `SELECT 1 AS seen FROM xp_events WHERE student_id = ? AND ref_type = ? AND ref_id = ?
       UNION ALL
       SELECT 1 AS seen FROM xp_bank WHERE student_id = ? AND ref_type = ? AND ref_id = ?
       LIMIT 1`,
    )
    .get(studentId, refType, refId, studentId, refType, refId) as
    | { seen: number }
    | undefined;

  return Boolean(row);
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

  db.prepare(
    "INSERT INTO sheets (id, student_id, subject, title, exam_date, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(
    randomUUID(),
    student.id,
    subject,
    title,
    examDate || null,
    toDateTime(new Date()),
  );

  revalidatePath("/");
}

export async function addTopicAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const sheetId = String(formData.get("sheetId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!sheetId || !title) return;

  const sheet = db
    .prepare("SELECT id FROM sheets WHERE id = ? AND student_id = ?")
    .get(sheetId, student.id) as { id: string } | undefined;
  if (!sheet) return;

  db.prepare(
    "INSERT INTO topics (id, sheet_id, title, status, updated_at) VALUES (?, ?, ?, 'not_started', ?)",
  ).run(randomUUID(), sheet.id, title, toDateTime(new Date()));

  revalidatePath("/");
}

export async function updateTopicStatusAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const topicId = String(formData.get("topicId") ?? "");
  const status = String(formData.get("status") ?? "") as TopicStatus;
  if (!topicId || !TOPIC_STATUSES.includes(status)) return;

  const now = new Date();

  // The status change and the boss it can defeat share one transaction, so a
  // boss can never be defeated without its reward, or paid twice.
  const run = db.transaction(() => {
    const topic = db
      .prepare(
        `SELECT t.status AS status, t.sheet_id AS sheet_id
           FROM topics t
           JOIN sheets s ON s.id = t.sheet_id
          WHERE t.id = ? AND s.student_id = ?`,
      )
      .get(topicId, student.id) as { status: TopicStatus; sheet_id: string } | undefined;
    if (!topic) return;

    const before = countTopics(topic.sheet_id);
    const wasComplete = before.total > 0 && before.pending === 0;

    const update = db
      .prepare(
        `UPDATE topics
            SET status = ?, updated_at = ?
          WHERE id = ?
            AND sheet_id IN (SELECT id FROM sheets WHERE student_id = ?)`,
      )
      .run(status, toDateTime(now), topicId, student.id);

    if (update.changes === 0) return;

    if (
      status === "done" &&
      topic.status !== "done" &&
      !alreadyAwarded(student.id, "topic", topicId)
    ) {
      const revision = topic.status === "needs_revision";
      const grant = grantXP(
        student.id,
        revision ? 15 : 10,
        revision ? "topic_revision_done" : "topic_done",
        now,
        { refType: "topic", refId: topicId },
      );
      grantXpStars(student.id, grant.granted, now);
    }

    grantFirstAction(student.id, now);

    const after = countTopics(topic.sheet_id);
    const nowComplete = after.total > 0 && after.pending === 0;
    if (
      !wasComplete &&
      nowComplete &&
      !alreadyAwarded(student.id, "sheet", topic.sheet_id)
    ) {
      const grant = grantXP(student.id, 50, "sheet_complete", now, {
        refType: "sheet",
        refId: topic.sheet_id,
      });
      grantXpStars(student.id, grant.granted, now);
    }

    syncBosses(student.id, now, topic.sheet_id);
  });

  run();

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

  const run = db.transaction(() => {
    // A sheet's trophies leave with it; deleting is the only way to lose one.
    db.prepare(
      `DELETE FROM inventory
        WHERE student_id = ?
          AND item_key IN (SELECT 'trophy:' || id FROM bosses WHERE sheet_id = ?)`,
    ).run(student.id, sheetId);

    db.prepare("DELETE FROM sheets WHERE id = ? AND student_id = ?").run(sheetId, student.id);
  });

  run();

  revalidatePath("/");
  revalidatePath("/sheets");
  revalidatePath("/arena");
}

export async function deleteTopicAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const topicId = String(formData.get("topicId") ?? "");
  if (!topicId) return;

  db.prepare(
    "DELETE FROM topics WHERE id = ? AND sheet_id IN (SELECT id FROM sheets WHERE student_id = ?)",
  ).run(topicId, student.id);

  revalidatePath("/");
}
