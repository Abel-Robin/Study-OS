import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ArenaQuestBoardView } from "@/components/arena/quest-board";
import { FocusTimer } from "@/components/focus/focus-timer";
import { getAchievementOverview } from "@/lib/achievements";
import { getArenaQuestBoard, type ArenaQuestBoard } from "@/lib/arena-quests";
import {
  DAILY_XP_CAP,
  levelProgress,
  streakMultiplier,
  xpEarnedToday,
} from "@/lib/award-service";
import { cachedRead } from "@/lib/read-cache";
import { getStudent, readSessionCookie } from "@/lib/session";

const TIER_BADGES: Record<string, string> = {
  bronze: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  silver: "border-slate-300/40 bg-slate-300/10 text-slate-200",
  gold: "border-yellow-400/40 bg-yellow-400/10 text-yellow-200",
  platinum: "border-cyan-300/40 bg-cyan-300/10 text-cyan-200",
  diamond: "border-violet-300/40 bg-violet-300/10 text-violet-200",
};

interface FocusPayload {
  board: ArenaQuestBoard | null;
  achievements: Awaited<ReturnType<typeof getAchievementOverview>>;
  todayXp: number;
}

async function readFocusPayload(studentId: string, hideGame: boolean): Promise<FocusPayload> {
  // Hidden game elements means no quests and no badge reads: the focus room
  // just logs sessions. Otherwise everything below is independent, so it all
  // goes out together.
  const [board, achievements, todayXp] = await Promise.all([
    hideGame ? Promise.resolve(null) : getArenaQuestBoard(studentId),
    hideGame ? Promise.resolve([]) : getAchievementOverview(studentId),
    xpEarnedToday(studentId),
  ]);

  return { board, achievements, todayXp };
}

const loadFocusPayload = (studentId: string, hideGame: boolean) =>
  cachedRead(`focus:${studentId}:${hideGame ? 0 : 1}`, 30_000, () =>
    readFocusPayload(studentId, hideGame),
  );

export default async function FocusPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const hideGame = student.hide_game === 1;
  const { board, achievements, todayXp } = await loadFocusPayload(student.id, hideGame);
  const progress = levelProgress(student.xp);
  const multiplier = streakMultiplier(student.streak);
  const unlockedCount = achievements.filter((badge) => badge.unlockedAt).length;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.35em] text-ember-400">Focus room</p>
          <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">
            Deep work, rewarded.
          </h1>
          <p className="mt-2 text-sm text-white/50">
            Every finished session adds to your streak and unlocks the next milestone.
          </p>
        </div>
        {!hideGame && (
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-white/70">
              Level {progress.level} · {progress.rank}
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-white/70">
              {student.streak} day streak · ×{multiplier.toFixed(1)}
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-white/70">
              ★ {student.stars_balance}
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-white/70">
              {todayXp}/{DAILY_XP_CAP} XP today
            </span>
          </div>
        )}
      </header>

      <div
        className={
          hideGame ? "max-w-sm" : "grid gap-6 lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)]"
        }
      >
        <FocusTimer
          streak={student.streak}
          multiplier={multiplier}
          showGame={!hideGame}
        />
        {!hideGame && board && <ArenaQuestBoardView board={board} />}
      </div>

      {!hideGame && (
      <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl text-white">Streak achievements</h2>
            <p className="mt-1 text-sm text-white/50">
              {unlockedCount} of {achievements.length} badges unlocked.
            </p>
          </div>
          <p className="text-xs text-white/35">
            Milestones award XP and stars directly, outside the daily XP cap.
          </p>
        </div>

        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {achievements.map((badge) => {
            const unlocked = Boolean(badge.unlockedAt);
            return (
              <li
                key={badge.key}
                className={`rounded-2xl border p-4 transition ${
                  unlocked
                    ? TIER_BADGES[badge.tier] ?? "border-white/20 bg-white/5"
                    : "border-white/10 bg-ink-900/50 text-white/45"
                }`}
              >
                <p className="text-2xl">{unlocked ? "🏅" : "🔒"}</p>
                <p className="mt-2 text-sm font-semibold">{badge.title}</p>
                <p className="mt-1 text-xs opacity-75">{badge.description}</p>
                <p className="mt-2 text-xs opacity-70">
                  +{badge.xp} XP · +{badge.stars} stars
                </p>
                {badge.unlockedAt && (
                  <p className="mt-1 text-[0.65rem] uppercase tracking-wider opacity-60">
                    {badge.unlockedAt.slice(0, 10)}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      )}
    </div>
  );
}
