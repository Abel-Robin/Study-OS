"use client";

import { useState } from "react";
import { addTopicAction } from "@/app/actions/sheets";
import { useRouter } from "next/navigation";

import { FlashcardsSection } from "@/components/sheets/flashcards-section";
import { AttemptsSection } from "@/components/sheets/attempts-section";

interface Topic {
  id: string;
  title: string;
}

interface Card {
  id: string;
  front: string;
  back: string;
  box: number;
  due_at: string;
  topic_id: string | null;
}

interface Attempt {
  id: string;
  label: string;
  score: number;
  out_of: number;
  taken_at: string;
  note: string | null;
}

interface SheetInnerProps {
  sheetId: string;
  topics: Topic[];
  cards: Card[];
  attempts: Attempt[];
}

export function SheetInner({
  sheetId,
  topics,
  cards,
  attempts,
}: SheetInnerProps) {
  const router = useRouter();
  const [chapter, setChapter] = useState("");

  async function handleAddChapter() {
    if (!chapter.trim()) return;
    const formData = new FormData();
    formData.set("sheetId", sheetId);
    formData.set("title", chapter.trim());
    await addTopicAction(formData);
    setChapter("");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-white/10 bg-white/[0.035] p-5">
        <h2 className="font-display text-xl text-white">Chapters</h2>
        <p className="mt-1 text-xs text-white/45">Each chapter is a topic. Adding it also creates a blank flashcard for it.</p>

        {topics.length === 0 ? (
          <p className="mt-2 border-t border-white/10 pt-3 text-sm text-white/40">
            No chapters yet. Add your first topic to start building flashcards.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {topics.map((topic) => (
              <li key={topic.id} className="rounded-xl border border-white/10 bg-ink-900/60 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">{topic.title}</p>
                    <p className="text-xs text-white/45">
                      {cards.filter((c) => c.topic_id === topic.id).length} card
                      {cards.filter((c) => c.topic_id === topic.id).length === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>
                <FlashcardsSection
                  sheetId={sheetId}
                  cards={cards.filter((c) => c.topic_id === topic.id)}
                  topics={topics}
                  hideGame={true}
                  initialCompact={false}
                />
              </li>
            ))}
          </ul>
        )}

        <form
          action={async () => {
            await handleAddChapter();
          }}
          className="mt-3 flex items-center gap-2 border-t border-white/10 pt-3"
        >
          <input
            name="chapter"
            value={chapter}
            required
            placeholder="Chapter name (e.g. Kirchhoff's laws)"
            onChange={(e) => setChapter(e.target.value)}
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
          />
          <button
            type="submit"
            className="rounded-xl border border-white/15 px-3 py-2 text-sm text-white/75 transition hover:bg-white/10 hover:text-white"
          >
            Add chapter
          </button>
        </form>
      </section>

      <AttemptsSection sheetId={sheetId} attempts={attempts} />
    </div>
  );
}
