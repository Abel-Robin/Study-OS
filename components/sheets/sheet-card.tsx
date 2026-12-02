import {
  addTopicAction,
  deleteSheetAction,
  deleteTopicAction,
  updateTopicStatusAction,
} from "@/app/actions/sheets";
import { formatDateLabel } from "@/lib/quests";
import type { TopicStatus } from "@/lib/types";
import { AttemptsSection } from "@/components/sheets/attempts-section";
import { FlashcardsSection } from "@/components/sheets/flashcards-section";

export interface SheetSummary {
  id: string;
  subject: string;
  title: string;
  exam_date: string | null;
}

export interface TopicSummary {
  id: string;
  title: string;
  status: TopicStatus;
}

const STATUS_OPTIONS: { value: TopicStatus; label: string; active: string }[] = [
  {
    value: "not_started",
    label: "Not started",
    active: "border-white/30 bg-white/10 text-white",
  },
  {
    value: "in_progress",
    label: "Studying",
    active: "border-sky-400/50 bg-sky-400/15 text-sky-200",
  },
  {
    value: "needs_revision",
    label: "Revision",
    active: "border-amber-400/50 bg-amber-400/15 text-amber-200",
  },
  {
    value: "done",
    label: "Done",
    active: "border-emerald-400/50 bg-emerald-400/15 text-emerald-200",
  },
];

export function SheetCard({
  sheet,
  topics,
  attempts = [],
  flashcards = [],
  hideGame = false,
}: {
  sheet: SheetSummary;
  topics: TopicSummary[];
  attempts?: { id: string; label: string; score: number; out_of: number; taken_at: string; note: string | null }[];
  flashcards?: { id: string; front: string; back: string; box: number; due_at: string; topic_id: string | null }[];
  hideGame?: boolean;
}) {
  const doneCount = topics.filter((topic) => topic.status === "done").length;
  const percent =
    topics.length > 0 ? Math.round((doneCount / topics.length) * 100) : 0;

  return (
    <article className="flex flex-col rounded-3xl border border-white/10 bg-white/[0.035] p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="rounded-full bg-ember-400/15 px-2.5 py-1 text-[0.65rem] font-semibold uppercase tracking-wider text-ember-300">
            {sheet.subject}
          </span>
          <h3 className="mt-3 text-lg font-semibold text-white">{sheet.title}</h3>
          <p className="mt-1 text-xs text-white/45">{formatDateLabel(sheet.exam_date)}</p>
        </div>
        <div className="text-right">
          <p className="text-2xl font-semibold text-white">{percent}%</p>
          <p className="text-xs text-white/40">
            {doneCount}/{topics.length} done
          </p>
        </div>
      </div>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-emerald-400" style={{ width: `${percent}%` }} />
      </div>

      <ul className="mt-4 space-y-2">
        {topics.length === 0 && (
          <li className="rounded-xl border border-dashed border-white/10 px-3 py-3 text-xs text-white/40">
            No topics yet.
          </li>
        )}
        {topics.map((topic) => (
          <li key={topic.id} className="rounded-2xl border border-white/10 bg-ink-900/60 p-3">
            <div className="flex items-start justify-between gap-2">
              <p
                className={`text-sm ${
                  topic.status === "done" ? "text-white/45 line-through" : "text-white/85"
                }`}
              >
                {topic.title}
              </p>
              <form action={deleteTopicAction}>
                <input type="hidden" name="topicId" value={topic.id} />
                <button
                  type="submit"
                  aria-label={`Delete ${topic.title}`}
                  className="rounded-md px-1.5 text-white/30 transition hover:bg-white/10 hover:text-rose-300"
                >
                  ×
                </button>
              </form>
            </div>
            <form action={updateTopicStatusAction} className="mt-2 flex flex-wrap gap-1.5">
              <input type="hidden" name="topicId" value={topic.id} />
              {STATUS_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="submit"
                  name="status"
                  value={option.value}
                  className={`rounded-lg border px-2 py-1 text-[0.68rem] transition ${
                    topic.status === option.value
                      ? option.active
                      : "border-white/10 text-white/45 hover:border-white/25 hover:text-white/80"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </form>
          </li>
        ))}
      </ul>

      <AttemptsSection sheetId={sheet.id} attempts={attempts} />
      <FlashcardsSection sheetId={sheet.id} cards={flashcards} topics={topics.map((t) => ({ id: t.id, title: t.title }))} hideGame={hideGame} />

      <form
        action={addTopicAction}
        className="mt-4 flex items-center gap-2 border-t border-white/10 pt-4"
      >
        <input type="hidden" name="sheetId" value={sheet.id} />
        <input
          name="title"
          required
          placeholder="Add a topic…"
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
        />
        <button
          type="submit"
          className="rounded-xl border border-white/15 px-3 py-2 text-sm text-white/75 transition hover:bg-white/10 hover:text-white"
        >
          Add
        </button>
      </form>

      <details className="mt-3 rounded-2xl border border-white/10 bg-ink-900/40">
        <summary className="cursor-pointer list-none px-3 py-2 text-xs text-white/40 transition hover:text-white/70">
          Done with this sheet?
        </summary>
        <div className="border-t border-white/10 p-3">
          <p className="text-xs leading-relaxed text-white/50">
            Removing &ldquo;{sheet.title}&rdquo; also removes its {topics.length} topic
            {topics.length === 1 ? "" : "s"} and any trophy it earned. XP you already banked
            stays. This can&rsquo;t be undone.
          </p>
          <form action={deleteSheetAction} className="mt-3">
            <input type="hidden" name="sheetId" value={sheet.id} />
            <button
              type="submit"
              className="rounded-xl border border-rose-400/30 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-400/10"
            >
              Delete sheet
            </button>
          </form>
        </div>
      </details>
    </article>
  );
}
