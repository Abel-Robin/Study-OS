"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { grantXP, grantXpStars } from "@/lib/award-service";
import { ensureBadges } from "@/lib/badges";
import { runSql, runSqlOne, runSqlExec } from "@/lib/db";
import { applyFlashcardRating, FLASHCARD_DAILY_XP_CAP, nextFlashcardDueAt } from "@/lib/flashcards";
import { toDateTime } from "@/lib/quests";
import { getStudent, readSessionCookie } from "@/lib/session";

async function currentStudent() {
  const cookieStore = await headers();
  return getStudent(await readSessionCookie(cookieStore.get("cookie")));
}

export interface FlashcardResult {
  ok: boolean;
  error?: string;
  field?: string;
  created?: number;
  badLines?: number[];
}

export async function createFlashcardAction(
  _prev: FlashcardResult | null,
  formData: FormData,
): Promise<FlashcardResult> {
  const student = await currentStudent();
  if (!student) return { ok: false, error: "Not signed in." };

  const sheetId = String(formData.get("sheetId") ?? "");
  const front = String(formData.get("front") ?? "").trim();
  const back = String(formData.get("back") ?? "").trim();
  const topicId = String(formData.get("topicId") ?? "").trim() || null;

  const sheet = (await runSqlOne<{ id: string }>(
    "SELECT id FROM sheets WHERE id = ? AND student_id = ?",
    [sheetId, student.id],
  )) as { id: string } | undefined;
  if (!sheet) return { ok: false, error: "Sheet not found." };

  if (!front || front.length > 200) return { ok: false, error: "Front is required.", field: "front" };
  if (front.length < 1) return { ok: false, error: "Front is required.", field: "front" };
  if (!back || back.length > 500) return { ok: false, error: "Back is required.", field: "back" };

  const topic = topicId
    ? ((await runSqlOne<{ id: string }>("SELECT id FROM topics WHERE id = ? AND sheet_id = ?", [topicId, sheetId])) as { id: string } | undefined)
    : null;
  if (topicId && !topic) return { ok: false, error: "Topic not found.", field: "topicId" };

  const now = new Date();
  await runSqlExec(
    `INSERT INTO flashcards
       (id, student_id, sheet_id, topic_id, front, back, box, due_at, last_reviewed_at, review_count, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, NULL, 0, ?)`,
    [
      randomUUID(),
      student.id,
      sheetId,
      topicId,
      front,
      back,
      toDateTime(now),
      toDateTime(now),
    ],
  );

  revalidatePath("/sheets");
  revalidatePath("/");
  return { ok: true };
}

export async function bulkFlashcardAction(
  _prev: FlashcardResult | null,
  formData: FormData,
): Promise<FlashcardResult> {
  const student = await currentStudent();
  if (!student) return { ok: false, error: "Not signed in." };

  const sheetId = String(formData.get("sheetId") ?? "");
  const raw = String(formData.get("bulk") ?? "");
  const sheet = (await runSqlOne<{ id: string }>(
    "SELECT id FROM sheets WHERE id = ? AND student_id = ?",
    [sheetId, student.id],
  )) as { id: string } | undefined;
  if (!sheet) return { ok: false, error: "Sheet not found." };

  const lines = raw.split(/\r?\n/);
  const cards: { front: string; back: string }[] = [];
  const badLines: number[] = [];
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const sepIndex = trimmed.indexOf(" - ") >= 0 ? trimmed.indexOf(" - ") : trimmed.indexOf(" = ");
    const sep = trimmed.indexOf(" - ") >= 0 ? " - " : " = ";
    if (sepIndex === -1) {
      badLines.push(index + 1);
      return;
    }
    const front = trimmed.slice(0, sepIndex).trim();
    const back = trimmed.slice(sepIndex + sep.length).trim();
    if (!front || !back) {
      badLines.push(index + 1);
      return;
    }
    cards.push({ front, back });
  });

  if (badLines.length > 0) {
    return { ok: false, error: `Line ${badLines[0]} has no - or =`, badLines };
  }

  const now = new Date();
  for (const card of cards) {
    await runSqlExec(
      `INSERT INTO flashcards
         (id, student_id, sheet_id, topic_id, front, back, box, due_at, last_reviewed_at, review_count, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, 1, ?, NULL, 0, ?)`,
      [randomUUID(), student.id, sheetId, card.front, card.back, toDateTime(now), toDateTime(now)],
    );
  }

  revalidatePath("/sheets");
  revalidatePath("/");
  return { ok: true, created: cards.length };
}

export async function updateFlashcardAction(
  _prev: FlashcardResult | null,
  formData: FormData,
): Promise<FlashcardResult> {
  const student = await currentStudent();
  if (!student) return { ok: false, error: "Not signed in." };

  const cardId = String(formData.get("cardId") ?? "");
  const front = String(formData.get("front") ?? "").trim();
  const back = String(formData.get("back") ?? "").trim();
  const topicId = String(formData.get("topicId") ?? "").trim() || null;

  const card = (await runSqlOne<{ id: string; sheet_id: string }>(
    "SELECT id, sheet_id FROM flashcards WHERE id = ? AND student_id = ?",
    [cardId, student.id],
  )) as { id: string; sheet_id: string } | undefined;
  if (!card) return { ok: false, error: "Card not found." };
  if (!front || front.length > 200) return { ok: false, error: "Front is required.", field: "front" };
  if (!back || back.length > 500) return { ok: false, error: "Back is required.", field: "back" };

  const topic = topicId
    ? ((await runSqlOne<{ id: string }>("SELECT id FROM topics WHERE id = ? AND sheet_id = ?", [topicId, card.sheet_id])) as { id: string } | undefined)
    : null;
  if (topicId && !topic) return { ok: false, error: "Topic not found.", field: "topicId" };

  await runSqlExec("UPDATE flashcards SET front = ?, back = ?, topic_id = ? WHERE id = ?", [front, back, topicId, cardId]);
  revalidatePath("/sheets");
  revalidatePath("/");
  return { ok: true };
}

export async function deleteFlashcardAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;
  const cardId = String(formData.get("cardId") ?? "");
  await runSqlExec(`DELETE FROM flashcards WHERE id = ? AND student_id = ?`, [cardId, student.id]);
  revalidatePath("/sheets");
  revalidatePath("/");
}

export async function reviewFlashcardAction(
  cardId: string,
  rating: "again" | "good" | "easy",
): Promise<{ xp: number; dueTomorrow: boolean }> {
  const student = await currentStudent();
  if (!student) return { xp: 0, dueTomorrow: false };

  const card = (await runSqlOne<{
    id: string;
    box: number;
    due_at: string;
    last_reviewed_at: string | null;
    sheet_id: string;
  }>(
    "SELECT f.id, f.box, f.due_at, f.last_reviewed_at, s.id AS sheet_id FROM flashcards f JOIN sheets s ON s.id = f.sheet_id WHERE f.id = ? AND f.student_id = ?",
    [cardId, student.id],
  )) as
    | {
        id: string;
        box: number;
        due_at: string;
        last_reviewed_at: string | null;
        sheet_id: string;
      }
    | undefined;
  if (!card) return { xp: 0, dueTomorrow: false };

  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const already = await runSqlOne<{ seen: number }>(
    "SELECT 1 AS seen FROM flashcard_reviews WHERE card_id = ? AND day = ?",
    [cardId, today],
  );
  if (already) return { xp: 0, dueTomorrow: false };

  const newBox = applyFlashcardRating(card.box, rating);
  const dueAt = nextFlashcardDueAt(now, newBox);
  const reviewId = randomUUID();

  // Run transactionally is not supported; do sequential awaits.
  await runSqlExec(
    `INSERT INTO flashcard_reviews (id, card_id, student_id, reviewed_at, rating, box_before, box_after, day)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [reviewId, cardId, student.id, toDateTime(now), rating, card.box, newBox, today],
  );

  await runSqlExec(
    `UPDATE flashcards
        SET box = ?, due_at = ?, last_reviewed_at = ?, review_count = review_count + 1
      WHERE id = ?`,
    [newBox, dueAt, toDateTime(now), cardId],
  );

  const wasDue = new Date(card.due_at).getTime() <= now.getTime();
  if (wasDue) {
    const dueNowRows = (await runSql<{ total: number }>(
      "SELECT COUNT(*) AS total FROM flashcards WHERE student_id = ? AND sheet_id = ? AND due_at <= ?",
      [student.id, card.sheet_id, toDateTime(now)],
    )) as { total: number }[];
    const dueNow = dueNowRows[0] ?? { total: 0 };
    if (dueNow.total === 0) {
      await runSqlExec(
        "INSERT INTO flashcard_due_snapshots (student_id, day, sheet_id) VALUES (?, ?, ?) ON CONFLICT (student_id, day, sheet_id) DO NOTHING",
        [student.id, today, card.sheet_id],
      );
    }
  }

  const todayCountRows = (await runSql<{ total: number }>(
    "SELECT COUNT(*) AS total FROM flashcard_reviews WHERE student_id = ? AND day = ?",
    [student.id, today],
  )) as { total: number }[];
  const todayCount = todayCountRows[0] ?? { total: 0 };

  let xp = 0;
  if (todayCount.total <= FLASHCARD_DAILY_XP_CAP) {
    const grant = await grantXP(student.id, 1, "flashcard_reviewed", now, {
      refType: "flashcard",
      refId: reviewId,
    });
    await grantXpStars(student.id, grant.granted, now);
    await ensureBadges(student.id, now);
    xp = grant.granted;
  }

  const xpResult = xp;
  revalidatePath("/sheets");
  revalidatePath("/");
  return { xp: xpResult, dueTomorrow: rating === "again" };
}