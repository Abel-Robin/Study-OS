import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { claimArenaQuestAction } from "@/app/actions/arena-quests";
import { getArenaQuestBoard, type ArenaQuest } from "@/lib/arena-quests";
import { getStudent, readSessionCookie } from "@/lib/session";
import type { QuestDifficulty } from "@/lib/types";

const DIFFICULTY_STYLES: Record<QuestDifficulty, string> = {
  easy: "border-white/15 bg-white/[0.05] text-white/60",
  medium: "border-sky-400/35 bg-sky-400/10 text-sky-200",
  stretch: "border-ember-400/40 bg-ember-400/10 text-ember-200",
};

function QuestCard({ quest }: { quest: ArenaQuest }) {
  const percent = Math.min(
    100,
    Math.round((quest.progress / Math.max(1, quest.target)) * 100),
  );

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

      <div className="mt-3 flex items-center justify-between gap-3">
        {quest.completed ? (
          <span className="text-xs text-emerald-200/80">Claimed</span>
        ) : quest.claimable ? (
          <span className="text-xs text-ember-200">Finished — ready to claim</span>
        ) : (
          <span className="text-xs text-white/35">Counted from your sessions and topics</span>
        )}

        {quest.completed ? (
          <span className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs text-emerald-200">
            Done
          </span>
        ) : (
          <form action={claimArenaQuestAction}>
            <input type="hidden" name="kind" value={quest.kind} />
            <input type="hidden" name="questId" value={quest.id} />
            <button
              type="submit"
              disabled={!quest.claimable}
              className="rounded-xl bg-ember-400 px-3.5 py-1.5 text-xs font-semibold text-ink-950 transition hover:bg-ember-300 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/35"
            >
              Claim
            </button>
          </form>
        )}
      </div>
    </li>
  );
}

export default async function ArenaQuestsPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const board = getArenaQuestBoard(student.id);
  const finished = [...board.daily, ...board.weekly].filter((quest) => quest.claimable).length;

  return (
    <div className="space-y-6">
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-white">Today&rsquo;s quests</h2>
            <p className="mt-1 text-sm text-white/50">
              {board.dailyLabel} · three quests, one from each band.
            </p>
          </div>
          <p className="text-xs text-white/35">
            {finished > 0
              ? `${finished} finished and waiting`
              : "Nothing waiting — progress fills as you study"}
          </p>
        </div>

        <ul className="mt-4 grid gap-3 lg:grid-cols-3">
          {board.daily.map((quest) => (
            <QuestCard key={quest.id} quest={quest} />
          ))}
        </ul>
      </section>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-white">This week</h2>
            <p className="mt-1 text-sm text-white/50">
              {board.weeklyLabel} · the same three every week, resetting on Monday.
            </p>
          </div>
        </div>

        <ul className="mt-4 grid gap-3 lg:grid-cols-3">
          {board.weekly.map((quest) => (
            <QuestCard key={quest.id} quest={quest} />
          ))}
        </ul>
      </section>

      <p className="text-xs leading-relaxed text-white/30">
        Dailies are drawn from a fixed pool of twelve, so a given date always offers the same
        three. Nothing here expires, nothing counts down and nothing turns red — a quest you
        miss simply is not there tomorrow.
      </p>
    </div>
  );
}
