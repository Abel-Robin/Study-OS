import { ClaimQuest } from "@/components/arena/claim-quest";
import type { ArenaQuest, ArenaQuestBoard } from "@/lib/arena-quests";
import type { QuestDifficulty } from "@/lib/types";

const DIFFICULTY_STYLES: Record<QuestDifficulty, string> = {
  easy: "border-white/15 bg-white/[0.05] text-white/60",
  medium: "border-sky-400/35 bg-sky-400/10 text-sky-200",
  stretch: "border-ember-400/40 bg-ember-400/10 text-ember-200",
};

function QuestCard({
  quest,
  remainingXp,
  multiplier,
}: {
  quest: ArenaQuest;
  remainingXp: number;
  multiplier: number;
}) {
  const percent = Math.min(
    100,
    Math.round((quest.progress / Math.max(1, quest.target)) * 100),
  );
  const paysNow = Math.round(quest.rewardXp * multiplier);
  const clipped = quest.claimable && remainingXp < paysNow;
  const banked = Math.max(0, paysNow - remainingXp);

  return (
    <li className="rounded-2xl border border-white/10 bg-ink-900/60 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span
            className={`rounded-full border px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wider ${DIFFICULTY_STYLES[quest.difficulty]}`}
          >
            {quest.difficulty === "stretch" ? "Stretch" : quest.difficulty}
          </span>
          <p
            className={`mt-2 text-sm font-medium ${
              quest.completed ? "text-white/50 line-through" : "text-white"
            }`}
          >
            {quest.description}
          </p>
        </div>
        <div className="shrink-0 text-right text-xs text-white/50">
          <p className="font-semibold text-ember-300">+{quest.rewardXp} XP</p>
          <p className="mt-0.5">+{quest.rewardStars} stars</p>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
          <div
            className={`h-full rounded-full ${
              quest.completed ? "bg-emerald-400" : "bg-gradient-to-r from-ember-500 to-ember-300"
            }`}
            style={{ width: `${percent}%` }}
          />
        </div>
        <span className="w-12 shrink-0 text-right text-xs tabular-nums text-white/55">
          {quest.progress}/{quest.target}
        </span>
      </div>

      {clipped && (
        <p className="mt-3 rounded-xl border border-ember-400/25 bg-ember-400/[0.06] px-3 py-2 text-xs leading-relaxed text-ember-100/85">
          <span className="font-semibold text-ember-200">Daily XP cap</span>
          {remainingXp === 0
            ? ` reached — this claim pays stars only today; ${banked} XP is banked for tomorrow.`
            : ` · claiming now pays ${remainingXp} of ${paysNow} XP today; ${banked} XP is banked for tomorrow.`}
        </p>
      )}

      <ClaimQuest quest={quest} />
    </li>
  );
}

/** The single quest board: pooled dailies, fixed weeklies and fixed monthlies. */
export function ArenaQuestBoardView({ board }: { board: ArenaQuestBoard }) {
  const sections = [
    {
      key: "daily",
      title: "Today’s quests",
      subtitle: `${board.dailyLabel} · three quests, one from each band.`,
      quests: board.daily,
    },
    {
      key: "weekly",
      title: "This week",
      subtitle: `${board.weeklyLabel} · the same three every week, resetting on Monday.`,
      quests: board.weekly,
    },
    {
      key: "monthly",
      title: "This month",
      subtitle: `${board.monthlyLabel} · three long goals, resetting on the first.`,
      quests: board.monthly,
    },
  ];

  const finished = sections
    .flatMap((section) => section.quests)
    .filter((quest) => quest.claimable).length;

  return (
    <div className="space-y-6">
      {sections.map((section) => (
        <section key={section.key}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-xl text-white">{section.title}</h2>
              <p className="mt-1 text-sm text-white/50">{section.subtitle}</p>
            </div>
            {section.key === "daily" && (
              <p className="text-xs text-white/35">
                {finished > 0
                  ? `${finished} finished and waiting`
                  : "Nothing waiting — progress fills as you study"}
              </p>
            )}
          </div>

          <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {section.quests.map((quest) => (
              <QuestCard
                key={quest.id}
                quest={quest}
                remainingXp={board.remainingXp}
                multiplier={board.multiplier}
              />
            ))}
          </ul>
        </section>
      ))}

      <p className="text-xs leading-relaxed text-white/30">
        Dailies are drawn from a fixed pool of twelve, so a given date always offers the same
        three. Nothing here expires, nothing counts down and nothing turns red — a quest you
        miss simply is not there tomorrow.
      </p>
    </div>
  );
}
