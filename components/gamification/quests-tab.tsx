"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { completeQuestAction } from "@/app/actions/quests";
import type {
  AwardQuestResult,
  QuestDifficulty,
  QuestKind,
  QuestTierView,
  Student,
} from "@/lib/types";

const TIER_ACCENTS: Record<
  QuestKind,
  { tab: string; ring: string; bar: string; badge: string }
> = {
  daily: {
    tab: "border-ember-400/60 bg-ember-400/15 text-ember-300",
    ring: "hover:border-ember-400/40",
    bar: "bg-gradient-to-r from-ember-500 to-ember-300",
    badge: "bg-ember-400/15 text-ember-300",
  },
  weekly: {
    tab: "border-sky-400/60 bg-sky-400/15 text-sky-200",
    ring: "hover:border-sky-400/40",
    bar: "bg-gradient-to-r from-sky-500 to-sky-300",
    badge: "bg-sky-400/15 text-sky-200",
  },
  monthly: {
    tab: "border-violet-400/60 bg-violet-400/15 text-violet-200",
    ring: "hover:border-violet-400/40",
    bar: "bg-gradient-to-r from-violet-500 to-violet-300",
    badge: "bg-violet-400/15 text-violet-200",
  },
  quarterly: {
    tab: "border-emerald-400/60 bg-emerald-400/15 text-emerald-200",
    ring: "hover:border-emerald-400/40",
    bar: "bg-gradient-to-r from-emerald-500 to-emerald-300",
    badge: "bg-emerald-400/15 text-emerald-200",
  },
};

const DIFFICULTY_LABELS: Record<QuestDifficulty, string> = {
  easy: "Easy",
  medium: "Medium",
  stretch: "Stretch",
};

export function QuestsTab({
  student,
  tiers,
}: {
  student: Student;
  tiers: QuestTierView[];
}) {
  const router = useRouter();
  const [activeKind, setActiveKind] = useState<QuestKind>("daily");
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [result, setResult] = useState<AwardQuestResult | null>(null);
  const [isPending, startTransition] = useTransition();

  const activeTier = tiers.find((tier) => tier.kind === activeKind) ?? tiers[0];

  if (!activeTier) return null;

  const accent = TIER_ACCENTS[activeTier.kind];

  function claim(kind: QuestKind, difficulty: QuestDifficulty) {
    const key = `${kind}:${difficulty}`;
    setPendingKey(key);
    setResult(null);
    startTransition(async () => {
      const response = await completeQuestAction(kind, difficulty);
      setResult(response);
      setPendingKey(null);
      router.refresh();
    });
  }

  const claimedTotal = tiers.reduce(
    (sum, tier) => sum + tier.quests.filter((quest) => quest.completed).length,
    0,
  );

  return (
    <section className="rounded-3xl border border-white/10 bg-white/[0.035] p-5 backdrop-blur">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl text-white">Quest board</h2>
          <p className="mt-1 text-sm text-white/55">
            Three quests per tier, fresh every period. {claimedTotal} claimed across all
            tiers.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-ink-900/80 px-3 py-1.5 text-xs text-white/70">
          <span className="size-1.5 rounded-full bg-ember-400" />
          {student.streak} day streak
        </div>
      </header>

      <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Quest tiers">
        {tiers.map((tier) => {
          const isActive = tier.kind === activeTier.kind;
          const claimed = tier.quests.filter((quest) => quest.completed).length;
          return (
            <button
              key={tier.kind}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setActiveKind(tier.kind);
                setResult(null);
              }}
              className={`rounded-full border px-3.5 py-1.5 text-sm transition ${
                isActive
                  ? TIER_ACCENTS[tier.kind].tab
                  : "border-white/10 bg-white/[0.03] text-white/60 hover:border-white/25 hover:text-white"
              }`}
            >
              {tier.label}
              <span className="ml-2 text-[0.65rem] uppercase tracking-wider opacity-70">
                {claimed}/3
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-white/45">
        <span>
          {activeTier.label} · {activeTier.periodLabel}
        </span>
        <span>
          {activeTier.periodStart} → {activeTier.periodEnd}
        </span>
      </div>

      {result && (
        <div
          className={`mt-4 rounded-2xl border px-4 py-3 text-sm ${
            !result.ok || result.alreadyCompleted
              ? "border-white/15 bg-white/5 text-white/70"
              : "border-emerald-400/30 bg-emerald-400/10 text-emerald-100"
          }`}
        >
          {!result.ok ? (
            <span>{result.reason ?? "That quest could not be claimed."}</span>
          ) : result.alreadyCompleted ? (
            <span>That quest was already claimed for this period. Nothing was added.</span>
          ) : (
            <span>
              +{result.xp} XP · +{result.stars} stars credited
              {result.achievementXp > 0
                ? ` · +${result.achievementXp} achievement XP, +${result.achievementStars} stars`
                : ""}
              {result.achievements.length > 0
                ? ` · unlocked ${result.achievements.map((badge) => badge.title).join(", ")}`
                : ""}
            </span>
          )}
        </div>
      )}

      <ul className="mt-4 space-y-3">
        {activeTier.quests.map((quest) => {
          const percent = Math.min(
            100,
            Math.round((quest.progress / Math.max(1, quest.target)) * 100),
          );
          const key = `${quest.kind}:${quest.difficulty}`;
          const busy = isPending && pendingKey === key;
          const ready = quest.progress >= quest.target;

          return (
            <li
              key={quest.id}
              className={`rounded-2xl border bg-ink-900/60 p-4 transition ${
                quest.completed
                  ? "border-emerald-400/25"
                  : `border-white/10 ${accent.ring}`
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider ${accent.badge}`}
                    >
                      {DIFFICULTY_LABELS[quest.difficulty]}
                    </span>
                    {ready && !quest.completed && (
                      <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-emerald-200">
                        Ready
                      </span>
                    )}
                  </div>
                  <p
                    className={`mt-2 text-sm font-medium ${
                      quest.completed ? "text-white/50 line-through" : "text-white"
                    }`}
                  >
                    {quest.description}
                  </p>
                </div>
                <div className="text-right text-xs text-white/50">
                  <p className="font-semibold text-ember-300">+{quest.rewardXp} XP</p>
                  <p className="mt-0.5">{quest.rewardStars} star reward</p>
                </div>
              </div>

              <div className="mt-3 flex items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all ${
                      quest.completed ? "bg-emerald-400" : accent.bar
                    }`}
                    style={{ width: `${percent}%` }}
                  />
                </div>
                <span className="w-16 shrink-0 text-right text-xs tabular-nums text-white/60">
                  {quest.progress}/{quest.target}
                </span>
              </div>

              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-xs text-white/40">
                  {quest.completed && quest.completedAt
                    ? `Claimed ${quest.completedAt.slice(0, 10)}`
                    : "Progress tracked from your sessions and topics"}
                </span>
                <button
                  type="button"
                  onClick={() => claim(quest.kind, quest.difficulty)}
                  disabled={quest.completed || busy || !ready}
                  className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                    quest.completed
                      ? "cursor-default bg-emerald-400/15 text-emerald-200"
                      : "bg-ember-400 text-ink-950 hover:bg-ember-300 disabled:opacity-60"
                  }`}
                >
                  {quest.completed
                    ? "Claimed"
                    : busy
                      ? "Claiming…"
                      : ready
                        ? "Claim reward"
                        : "Not finished yet"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
