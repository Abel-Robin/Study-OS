"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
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
    const update = db
      .prepare(
        `UPDATE topics
            SET status = ?, updated_at = ?
          WHERE id = ?
            AND sheet_id IN (SELECT id FROM sheets WHERE student_id = ?)`,
      )
      .run(status, toDateTime(now), topicId, student.id);

    if (update.changes === 0) return;

    const topic = db
      .prepare("SELECT sheet_id FROM topics WHERE id = ?")
      .get(topicId) as { sheet_id: string } | undefined;
    if (!topic) return;

    syncBosses(student.id, now, topic.sheet_id);
  });

  run();

  revalidatePath("/");
  revalidatePath("/arena");
  revalidatePath("/arena/progress");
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
