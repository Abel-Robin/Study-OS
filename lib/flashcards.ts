import { addDays, startOfDay, toDateKey, toDateTime } from "./quests";

export const FLASHCARD_BOX_INTERVALS: readonly number[] = [1, 3, 7, 14, 30] as const;
export const FLASHCARD_DAILY_XP_CAP = 20;
export const FLASHCARD_XP_PER_REVIEW = 1;

export function boxIntervalDays(box: number): number {
  const index = Math.min(Math.max(box, 1), FLASHCARD_BOX_INTERVALS.length) - 1;
  return FLASHCARD_BOX_INTERVALS[index];
}

export function applyFlashcardRating(box: number, rating: "again" | "good" | "easy"): number {
  if (rating === "again") return 1;
  if (rating === "good") return Math.min(5, box + 1);
  return Math.min(5, box + 2);
}

export function nextFlashcardDueAt(reviewedAt: Date, newBox: number): string {
  return toDateTime(addDays(reviewedAt, boxIntervalDays(newBox)));
}

export function flashcardDue(card: { due_at: string; last_reviewed_at: string | null }, now: Date = new Date()): boolean {
  if (new Date(card.due_at).getTime() > now.getTime()) return false;
  if (!card.last_reviewed_at) return true;
  const lastDay = card.last_reviewed_at.slice(0, 10);
  const today = toDateKey(startOfDay(now));
  return lastDay !== today;
}

export function todayKey(now: Date = new Date()): string {
  return toDateKey(startOfDay(now));
}