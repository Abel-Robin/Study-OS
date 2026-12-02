"use client";

import { useActionState } from "react";
import { claimArenaQuestAction } from "@/app/actions/arena-quests";
import type { ArenaQuest, ClaimQuestState } from "@/lib/arena-quests";

export function ClaimQuest({ quest }: { quest: ArenaQuest }) {
  const [state, action, pending] = useActionState<ClaimQuestState | null, FormData>(
    claimArenaQuestAction,
    null,
  );

  const mine = state && state.questId === quest.id ? state : null;
  const claimed = quest.completed || Boolean(mine?.ok);
  const banked = mine?.ok === true ? mine.banked : 0;

  return (
    <div className="mt-3">
      <div className="flex items-center justify-between gap-3">
        {claimed ? (
          <span className="text-xs text-emerald-200/80">Claimed</span>
        ) : quest.claimable ? (
          <span className="text-xs text-ember-200">Finished — ready to claim</span>
        ) : (
          <span className="text-xs text-white/35">
            Counted from your sessions and topics
          </span>
        )}

        {claimed ? (
          <span className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs text-emerald-200">
            Done
          </span>
        ) : (
          <form action={action}>
            <input type="hidden" name="kind" value={quest.kind} />
            <input type="hidden" name="questId" value={quest.id} />
            <button
              type="submit"
              disabled={!quest.claimable || pending}
              className="rounded-xl bg-ember-400 px-3.5 py-1.5 text-xs font-semibold text-ink-950 transition hover:bg-ember-300 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/35"
            >
              {pending ? "Claiming…" : "Claim"}
            </button>
          </form>
        )}
      </div>

      {mine && (
        <p
          className={`mt-2 rounded-xl border px-3 py-2 text-xs ${
            mine.ok
              ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-100"
              : "border-white/10 bg-white/[0.04] text-white/60"
          }`}
        >
          {mine.ok
            ? `Credited ${mine.xp} XP and ${mine.stars} stars.${
                banked > 0 ? ` ${banked} XP is banked for tomorrow.` : ""
              }`
            : mine.reason}
        </p>
      )}
    </div>
  );
}
