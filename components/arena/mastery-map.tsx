import { updateTopicStatusAction } from "@/app/actions/sheets";
import type { TopicStatus } from "@/lib/types";

export interface MasteryTopic {
  id: string;
  title: string;
  status: TopicStatus;
}

const NODE_STYLES: Record<
  TopicStatus,
  { ring: string; glyph: string; label: string; chip: string }
> = {
  not_started: {
    ring: "border-white/20 bg-ink-900 text-white/40",
    glyph: "•",
    label: "Not started",
    chip: "border-white/10 text-white/45",
  },
  in_progress: {
    ring: "border-sky-400/50 bg-sky-400/15 text-sky-200",
    glyph: "▸",
    label: "Studying",
    chip: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  },
  needs_revision: {
    ring: "border-amber-400/50 bg-amber-400/15 text-amber-200",
    glyph: "!",
    label: "Needs revision",
    chip: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  },
  done: {
    ring: "border-emerald-400/50 bg-emerald-400/15 text-emerald-200",
    glyph: "✓",
    label: "Done",
    chip: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  },
};

const STATUS_ORDER: readonly { value: TopicStatus; label: string }[] = [
  { value: "not_started", label: "Not started" },
  { value: "in_progress", label: "Studying" },
  { value: "needs_revision", label: "Revision" },
  { value: "done", label: "Done" },
];

/**
 * One path per sheet: a node for every topic, filled by its status. Opening a
 * node offers the same status controls the sheet card uses, so there is only
 * one mutation path for a topic.
 */
export function MasteryMap({
  sheet,
  topics,
}: {
  sheet: { id: string; subject: string; title: string; examDate: string | null };
  topics: MasteryTopic[];
}) {
  const done = topics.filter((topic) => topic.status === "done").length;
  const percent = topics.length > 0 ? Math.round((done / topics.length) * 100) : 0;

  return (
    <article className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="rounded-full bg-ember-400/15 px-2.5 py-1 text-[0.65rem] font-semibold uppercase tracking-wider text-ember-300">
            {sheet.subject}
          </span>
          <h3 className="mt-3 text-lg font-semibold text-white">{sheet.title}</h3>
        </div>
        <p className="text-xs text-white/45">
          {done}/{topics.length} nodes · {percent}%
        </p>
      </div>

      {topics.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-white/10 px-3 py-4 text-xs text-white/40">
          No topics on this sheet yet, so there is nothing to map.
        </p>
      ) : (
        <div className="relative mt-4">
          <span
            aria-hidden="true"
            className="absolute bottom-4 left-[0.85rem] top-4 w-px bg-white/10"
          />
          <ol className="space-y-1.5">
            {topics.map((topic) => {
              const style = NODE_STYLES[topic.status];
              return (
                <li key={topic.id} className="relative pl-9">
                  <span
                    aria-hidden="true"
                    className={`absolute left-0 top-1.5 grid size-7 place-items-center rounded-full border text-xs ${style.ring}`}
                  >
                    {style.glyph}
                  </span>
                  <details className="group rounded-2xl border border-white/10 bg-ink-900/50">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2">
                      <span
                        className={`min-w-0 truncate text-sm ${
                          topic.status === "done" ? "text-white/50" : "text-white/85"
                        }`}
                      >
                        {topic.title}
                      </span>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[0.6rem] uppercase tracking-wider ${style.chip}`}
                      >
                        {style.label}
                      </span>
                    </summary>
                    <form
                      action={updateTopicStatusAction}
                      className="flex flex-wrap gap-1.5 border-t border-white/10 p-3"
                    >
                      <input type="hidden" name="topicId" value={topic.id} />
                      {STATUS_ORDER.map((option) => (
                        <button
                          key={option.value}
                          type="submit"
                          name="status"
                          value={option.value}
                          disabled={option.value === topic.status}
                          className={`rounded-lg border px-2 py-1 text-[0.68rem] transition ${
                            option.value === topic.status
                              ? "border-white/25 bg-white/10 text-white/70"
                              : "border-white/10 text-white/45 hover:border-white/25 hover:text-white/80"
                          }`}
                        >
                          {option.label}
                        </button>
                      ))}
                    </form>
                  </details>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </article>
  );
}
