"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createAttemptAction, deleteAttemptAction, updateAttemptAction, type AttemptResult } from "@/app/actions/attempts";

interface Attempt {
  id: string;
  label: string;
  score: number;
  out_of: number;
  taken_at: string;
  note: string | null;
}

function formatDate(value: string): string {
  const date = new Date(`${value}T00:00:00`);
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function percent(a: Attempt): number {
  return a.out_of > 0 ? Math.round((a.score / a.out_of) * 100) : 0;
}

export function AttemptsSection({ sheetId, attempts, onRefresh }: { sheetId: string; attempts: Attempt[]; onRefresh?: () => void }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Attempt | null>(null);
  const [createState, createAction, createPending] = useActionState<AttemptResult | null, FormData>(
    createAttemptAction,
    null,
  );
  const [_updateState, updateAction, updatePending] = useActionState<AttemptResult | null, FormData>(
    updateAttemptAction,
    null,
  );
  const router = useRouter();
  const [deleteState, deleteAction, _deletePending] = useActionState<{ ok: boolean; id?: string } | null, FormData>(
    deleteAttemptAction,
    null,
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);
  useEffect(() => {
    if (deleteState?.ok && deleteState.id) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDeletingId(null);
      onRefresh?.();
      router.refresh();
    }
  }, [deleteState, router]);
  const sorted = [...attempts].sort((a, b) => b.taken_at.localeCompare(a.taken_at));
  const pcts = sorted.slice(0, 8).map(percent).reverse();
  const best = attempts.length ? Math.max(...attempts.map(percent)) : 0;
  const avg = attempts.length ? Math.round(attempts.reduce((s, a) => s + percent(a), 0) / attempts.length) : 0;

  return (
    <div className="mt-4 border-t border-white/10 pt-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-white">Past papers</h4>
          <p className="text-xs text-white/45">Log your practice papers and see how the scores move.</p>
        </div>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="rounded-xl border border-white/15 px-3 py-1.5 text-xs text-white/75 transition hover:bg-white/10 hover:text-white"
        >
          + Log an attempt
        </button>
      </div>

      {attempts.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/10 px-3 py-3 text-xs text-white/40">
          No attempts yet. Add your first paper to start the trend.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-3 text-xs text-white/60">
            <span>Best {best}%</span>
            <span>Average {avg}%</span>
            <span>{attempts.length} paper{attempts.length === 1 ? "" : "s"}</span>
          </div>
          {attempts.length >= 3 && (
            <svg viewBox="0 0 160 40" className="h-10 w-full text-ember-300" preserveAspectRatio="none">
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                points={pcts
                  .map((p, i) => `${(i / Math.max(1, pcts.length - 1)) * 160},${40 - (p / 100) * 36 - 2}`)
                  .join(" ")}
              />
            </svg>
          )}
          <ul className="space-y-2">
            {sorted.map((a) => (
              <li key={a.id} className="rounded-xl border border-white/10 bg-ink-900/60 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm text-white/85">{a.label}</p>
                    <p className="text-xs text-white/45">
                      {formatDate(a.taken_at)} · {a.score} / {a.out_of}{" "}
                      <span className="rounded-full border border-white/15 px-2 py-0.5 text-[0.65rem] text-white/70">
                        {percent(a)}%
                      </span>
                    </p>
                    {a.note && <p className="mt-1 text-xs text-white/40">{a.note}</p>}
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setEditing(a)}
                      className="rounded-md px-2 py-1 text-xs text-white/40 hover:bg-white/10 hover:text-white"
                    >
                      Edit
                    </button>
                                        {deletingId === a.id ? (
                      <p className="text-xs text-rose-300 pt-1 animate-pulse">Deleting…</p>
                    ) : (
                      <form action={deleteAction}>
                        <input type="hidden" name="attemptId" value={a.id} />
                        <button
                          type="submit"
                          onClick={(e) => {
                            if (!confirm("Delete this attempt? The 10 XP it earned stays on your record.")) {
                              e.preventDefault();
                              return;
                            }
                            setDeletingId(a.id);
                          }}
                          className="rounded-md px-2 py-1 text-xs text-rose-300 hover:bg-rose-400/10"
                        >
                          Delete
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {adding && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            action={createAction}
            className="w-full max-w-md space-y-3 rounded-2xl border border-white/10 bg-ink-900 p-5"
          >
            <input type="hidden" name="sheetId" value={sheetId} />
            <h4 className="font-display text-lg text-white">Log an attempt</h4>
            <input
              name="label"
              required
              maxLength={60}
              placeholder="Physics 2023 Paper 1"
              className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            />
            {createState?.field === "label" && <p className="text-xs text-rose-300">{createState.error}</p>}
            <div className="grid grid-cols-2 gap-2">
              <input
                name="score"
                type="number"
                min={0}
                required
                placeholder="Score"
                className="rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
              />
              <input
                name="outOf"
                type="number"
                min={1}
                required
                placeholder="Total"
                className="rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
              />
            </div>
            {createState?.field === "score" && <p className="text-xs text-rose-300">{createState.error}</p>}
            {createState?.field === "outOf" && <p className="text-xs text-rose-300">{createState.error}</p>}
            <input
              name="takenAt"
              type="date"
              defaultValue={new Date().toISOString().slice(0, 10)}
              className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            />
            {createState?.field === "takenAt" && <p className="text-xs text-rose-300">{createState.error}</p>}
            <textarea
              name="note"
              maxLength={280}
              placeholder="Note (optional)"
              className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdding(false)} className="rounded-xl border border-white/15 px-3 py-2 text-sm text-white/75">
                Cancel
              </button>
              <button type="submit" disabled={createPending} className="rounded-xl bg-ember-400 px-3 py-2 text-sm font-semibold text-ink-950 disabled:opacity-50">
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            action={updateAction}
            className="w-full max-w-md space-y-3 rounded-2xl border border-white/10 bg-ink-900 p-5"
          >
            <input type="hidden" name="attemptId" value={editing.id} />
            <h4 className="font-display text-lg text-white">Edit attempt</h4>
            <input
              name="label"
              required
              maxLength={60}
              defaultValue={editing.label}
              className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                name="score"
                type="number"
                min={0}
                required
                defaultValue={editing.score}
                className="rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
              />
              <input
                name="outOf"
                type="number"
                min={1}
                required
                defaultValue={editing.out_of}
                className="rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
              />
            </div>
            <input
              name="takenAt"
              type="date"
              defaultValue={editing.taken_at}
              className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            />
            <textarea
              name="note"
              maxLength={280}
              defaultValue={editing.note ?? ""}
              className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="rounded-xl border border-white/15 px-3 py-2 text-sm text-white/75">
                Cancel
              </button>
              <button type="submit" disabled={updatePending} className="rounded-xl bg-ember-400 px-3 py-2 text-sm font-semibold text-ink-950 disabled:opacity-50">
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}