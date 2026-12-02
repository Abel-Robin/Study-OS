"use client";

import { useEffect, useActionState, useState } from "react";
import {
  bulkFlashcardAction,
  createFlashcardAction,
  deleteFlashcardAction,
  reviewFlashcardAction,
  updateFlashcardAction,
  type FlashcardResult,
} from "@/app/actions/flashcards";

interface Card {
  id: string;
  front: string;
  back: string;
  box: number;
  due_at: string;
  topic_id: string | null;
}

interface Topic {
  id: string;
  title: string;
}

function isDue(card: Card): boolean {
  return new Date(card.due_at).getTime() <= Date.now();
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function FlashcardsSection({
  sheetId,
  cards,
  topics,
  hideGame,
  initialCompact = false,
}: {
  sheetId: string;
  cards: Card[];
  topics: Topic[];
  hideGame?: boolean;
  initialCompact?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [compact, setCompact] = useState(initialCompact ?? false);
  const [editing, setEditing] = useState<Card | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [reviewQueue, setReviewQueue] = useState<Card[]>([]);
  const [originalQueueLength, setOriginalQueueLength] = useState(0);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [xpEarned, setXpEarned] = useState(0);
  const [dueTomorrow, setDueTomorrow] = useState(0);
  const [finished, setFinished] = useState(false);

  const [createState, createAction, createPending] = useActionState<FlashcardResult | null, FormData>(
    createFlashcardAction,
    null,
  );
  const [bulkState, bulkAction, bulkPending] = useActionState<FlashcardResult | null, FormData>(
    bulkFlashcardAction,
    null,
  );
  const [updateState, updateAction, updatePending] = useActionState<FlashcardResult | null, FormData>(
    updateFlashcardAction,
    null,
  );

  const dueCards = cards.filter(isDue);
  const dueCount = dueCards.length;

  useEffect(() => {
    if (!reviewing || finished) return;
    function onKey(e: KeyboardEvent) {
      if (e.code === "Space" || e.code === "Enter") {
        if (!flipped) setFlipped(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reviewing, finished, flipped]);

  function startReview() {
    const due = cards.filter(isDue);
    if (due.length === 0) {
      setFinished(true);
      return;
    }
    setReviewQueue([...due]);
    setOriginalQueueLength(due.length);
    setReviewIndex(0);
    setFlipped(false);
    setReviewedCount(0);
    setXpEarned(0);
    setDueTomorrow(0);
    setFinished(false);
    setReviewing(true);
  }

  async function handleRating(rating: "again" | "good" | "easy") {
    const card = reviewQueue[reviewIndex];
    if (!card) return;
    const result = await reviewFlashcardAction(card.id, rating);
    setXpEarned((x) => x + result.xp);
    if (result.dueTomorrow) setDueTomorrow((d) => d + 1);
    setReviewedCount((c) => c + 1);

    const newQueue = [...reviewQueue];
    if (rating === "again") {
      const insertAt = Math.min(newQueue.length, Math.max(0, reviewIndex + 3));
      newQueue.splice(reviewIndex, 1);
      const target = Math.min(insertAt, newQueue.length);
      newQueue.splice(Math.max(0, target), 0, card);
      if (newQueue.length === 0 || reviewIndex >= newQueue.length) {
        setFinished(true);
        setReviewing(false);
        return;
      }
      setReviewQueue(newQueue);
      setFlipped(false);
    } else {
      newQueue.splice(reviewIndex, 1);
      setReviewQueue(newQueue);
      setFlipped(false);
      if (newQueue.length === 0 || reviewIndex >= newQueue.length) {
        setFinished(true);
        setReviewing(false);
      }
    }
  }

  const currentCard = reviewQueue[reviewIndex];

  function cardBody(card: Card) {
    return (
      <div className="min-w-0">
        <p className="truncate text-sm text-white/85">{card.front}</p>
        {compact && card.back ? (
          <p className="truncate text-xs text-white/40">…{card.back.slice(-60)}</p>
        ) : card.back ? (
          <p className="truncate text-xs text-white/40">{card.back}</p>
        ) : null}
        <p className="mt-1 text-[0.65rem] text-white/35">
          Box {card.box} · due {formatDate(card.due_at)}
        </p>
      </div>
    );
  }

  return (
    <div className="mt-4 border-t border-white/10 pt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-white">Flashcards</h4>
          <p className="text-xs text-white/45">
            {dueCount > 0 ? `${dueCount} due` : "Nothing due"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={dueCount === 0}
            onClick={startReview}
            className="rounded-xl border border-white/15 px-3 py-1.5 text-xs text-white/75 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            Review
          </button>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="rounded-xl border border-white/15 px-3 py-1.5 text-xs text-white/75 transition hover:bg-white/10 hover:text-white"
          >
            + Add card
          </button>
          <button
            type="button"
            onClick={() => setBulkOpen(true)}
            className="rounded-xl border border-white/15 px-3 py-1.5 text-xs text-white/75 transition hover:bg-white/10 hover:text-white"
          >
            Bulk paste
          </button>
        </div>
        <button
          type="button"
          onClick={() => setCompact((c) => !c)}
          className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-white/60 transition hover:bg-white/10 hover:text-white"
        >
          {compact ? "Expand cards" : "Compact cards"}
        </button>
      </div>

      <ul className="space-y-2">
        {cards.map((card) => (
          <li
            key={card.id}
            className={`rounded-xl border transition ${compact ? "border-white/10 bg-ink-900/60 p-2" : "border-white/10 bg-ink-900/60 p-3"}`}
          >
            {compact ? (
              <div className="flex items-start justify-between gap-2">
                {cardBody(card)}
                <div className="flex gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditing(card)}
                    className="rounded-md px-2 py-1 text-xs text-white/40 hover:bg-white/10 hover:text-white"
                  >
                    Edit
                  </button>
                  <form action={deleteFlashcardAction}>
                    <input type="hidden" name="cardId" value={card.id} />
                    <button type="submit" className="rounded-md px-2 py-1 text-xs text-rose-300 hover:bg-rose-400/10">
                      Delete
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-2">
                {cardBody(card)}
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setEditing(card)}
                    className="rounded-md px-2 py-1 text-xs text-white/40 hover:bg-white/10 hover:text-white"
                  >
                    Edit
                  </button>
                  <form action={deleteFlashcardAction}>
                    <input type="hidden" name="cardId" value={card.id} />
                    <button type="submit" className="rounded-md px-2 py-1 text-xs text-rose-300 hover:bg-rose-400/10">
                      Delete
                    </button>
                  </form>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>

      {adding && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form action={createAction} className="w-full max-w-md space-y-3 rounded-2xl border border-white/10 bg-ink-900 p-5">
            <input type="hidden" name="sheetId" value={sheetId} />
            <h4 className="font-display text-lg text-white">Add card</h4>
            <input
              name="front"
              required
              maxLength={200}
              placeholder="Front"
              className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            />
            <textarea
              name="back"
              required
              maxLength={500}
              placeholder="Back"
              className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            />
            <select
              name="topicId"
              className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            >
              <option value="">No topic</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdding(false)} className="rounded-xl border border-white/15 px-3 py-2 text-sm text-white/75">
                Cancel
              </button>
              <button
                type="submit"
                name="addAnother"
                value="0"
                disabled={createPending}
                className="rounded-xl bg-ember-400 px-3 py-2 text-sm font-semibold text-ink-950 disabled:opacity-50"
              >
                Save
              </button>
              <button
                type="submit"
                name="addAnother"
                value="1"
                disabled={createPending}
                className="rounded-xl border border-ember-400/40 px-3 py-2 text-sm font-semibold text-ember-300 disabled:opacity-50"
              >
                Save & add another
              </button>
            </div>
            {createState?.error && <p className="text-xs text-rose-300">{createState.error}</p>}
            {createState?.ok && <p className="text-xs text-emerald-300">Saved.</p>}
          </form>
        </div>
      )}

      {bulkOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form action={bulkAction} className="w-full max-w-md space-y-3 rounded-2xl border border-white/10 bg-ink-900 p-5">
            <input type="hidden" name="sheetId" value={sheetId} />
            <h4 className="font-display text-lg text-white">Bulk paste</h4>
            <textarea
              name="bulk"
              placeholder="Mitochondria - Powerhouse of the cell"
              className="h-40 w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            />
            <p className="text-xs text-white/45">One card per line. Split on the first - or =.</p>
            {bulkState?.badLines && bulkState.badLines.length > 0 && (
              <p className="text-xs text-rose-300">Line {bulkState.badLines[0]} has no - or =</p>
            )}
            {bulkState?.ok && <p className="text-xs text-emerald-300">{bulkState.created} cards will be created</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBulkOpen(false)} className="rounded-xl border border-white/15 px-3 py-2 text-sm text-white/75">
                Close
              </button>
              <button type="submit" disabled={bulkPending} className="rounded-xl bg-ember-400 px-3 py-2 text-sm font-semibold text-ink-950 disabled:opacity-50">
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form action={updateAction} className="w-full max-w-md space-y-3 rounded-2xl border border-white/10 bg-ink-900 p-5">
            <input type="hidden" name="cardId" value={editing.id} />
            <h4 className="font-display text-lg text-white">Edit card</h4>
            <input
              name="front"
              required
              maxLength={200}
              defaultValue={editing.front}
              className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            />
            <textarea
              name="back"
              required
              maxLength={500}
              defaultValue={editing.back}
              className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            />
            <select
              name="topicId"
              defaultValue={editing.topic_id ?? ""}
              className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            >
              <option value="">No topic</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="rounded-xl border border-white/15 px-3 py-2 text-sm text-white/75">
                Cancel
              </button>
              <button type="submit" disabled={updatePending} className="rounded-xl bg-ember-400 px-3 py-2 text-sm font-semibold text-ink-950 disabled:opacity-50">
                Save
              </button>
            </div>
            {updateState?.error && <p className="text-xs text-rose-300">{updateState.error}</p>}
          </form>
        </div>
      )}

      {reviewing && currentCard && !finished && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-ink-950 p-6">
          <div className="w-full max-w-md space-y-4 text-center">
            <div className="flex items-center justify-between text-xs text-white/50">
              <button type="button" onClick={() => setReviewing(false)} className="rounded-md px-2 py-1 hover:bg-white/10">
                Close
              </button>
              <span>
                {reviewedCount + 1} of {originalQueueLength}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-ember-400"
                style={{ width: `${(reviewedCount / Math.max(1, originalQueueLength)) * 100}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => setFlipped(true)}
              className="w-full rounded-3xl border border-white/10 bg-white/[0.03] p-8 text-left"
            >
              <p className="text-lg text-white">{currentCard.front}</p>
              {flipped && (
                <p className="mt-4 border-t border-white/10 pt-4 text-sm text-white/70">{currentCard.back}</p>
              )}
            </button>
            {flipped && (
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleRating("again")}
                  className="rounded-xl border border-rose-400/30 px-3 py-3 text-sm text-rose-200"
                >
                  Again
                </button>
                <button
                  type="button"
                  onClick={() => handleRating("good")}
                  className="rounded-xl border border-white/15 px-3 py-3 text-sm text-white/75"
                >
                  Good
                </button>
                <button
                  type="button"
                  onClick={() => handleRating("easy")}
                  className="rounded-xl border border-emerald-400/30 px-3 py-3 text-sm text-emerald-200"
                >
                  Easy
                </button>
              </div>
            )}
            {!flipped && <p className="text-xs text-white/40">Tap card or press Space to flip</p>}
          </div>
        </div>
      )}

      {finished && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950 p-6">
          <div className="w-full max-w-md space-y-4 text-center">
            <p className="font-display text-2xl text-white">
              Reviewed {reviewedCount} cards
              {!hideGame && ` · ${xpEarned} XP earned`}
              {" · "}{dueTomorrow} due tomorrow
            </p>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setReviewing(false)}
                className="rounded-xl bg-ember-400 px-4 py-2 text-sm font-semibold text-ink-950"
              >
                Done
              </button>
              <button
                type="button"
                disabled={dueCards.length === 0}
                onClick={startReview}
                className="rounded-xl border border-white/15 px-4 py-2 text-sm text-white/75 disabled:opacity-40"
              >
                Review again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
