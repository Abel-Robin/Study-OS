import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { claimDailyRewardAction, prestigeAction, undoPrestigeAction } from "@/app/actions/arena";
import { BossCard } from "@/components/arena/boss-card";
import { equippedItems, PlayerAvatar, PlayerBanner } from "@/components/arena/player-look";
import { getArenaOverview } from "@/lib/arena";
import { getBossBoard } from "@/lib/bosses";
import {
  getPrestigeState,
  PRESTIGE_LEVEL,
  PRESTIGE_MAX,
  PRESTIGE_STARS,
} from "@/lib/prestige";
import { cachedRead } from "@/lib/read-cache";
import { getSeasonOverview, seasonProgress } from "@/lib/seasons";
import { getSeasonTabHref } from "@/lib/nav";
import { getShopState } from "@/lib/shop";
import { getStudent, readSessionCookie } from "@/lib/session";

const SEASON_TIERS = 20;

function Tile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-4">
      <p className="text-[0.65rem] uppercase tracking-[0.22em] text-white/40">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-white">{value}</p>
      {hint && <p className="mt-1 text-xs text-white/45">{hint}</p>}
    </div>
  );
}

interface ArenaHomePayload {
  overview: Awaited<ReturnType<typeof getArenaOverview>>;
  shop: Awaited<ReturnType<typeof getShopState>>;
  prestigeState: Awaited<ReturnType<typeof getPrestigeState>>;
  seasonOverview: Awaited<ReturnType<typeof getSeasonOverview>>;
  bossBoardRaw: Awaited<ReturnType<typeof getBossBoard>>;
}

/**
 * Every section reads its own rows, so they all go out at once. Season XP
 * comes back with the season overview instead of a second round trip, and the
 * whole payload is reused until something is written.
 */
async function readArenaHome(studentId: string): Promise<ArenaHomePayload> {
  const [overview, shop, prestigeState, seasonOverview, bossBoardRaw] = await Promise.all([
    getArenaOverview(studentId),
    getShopState(studentId),
    getPrestigeState(studentId),
    getSeasonOverview(studentId),
    getBossBoard(studentId),
  ]);

  return { overview, shop, prestigeState, seasonOverview, bossBoardRaw };
}

const loadArenaHome = (studentId: string) =>
  cachedRead(`arena-home:${studentId}`, 30_000, () => readArenaHome(studentId));

export default async function ArenaHomePage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const { overview, shop, prestigeState, seasonOverview, bossBoardRaw } =
    await loadArenaHome(student.id);

  if (!overview || !seasonOverview) {
    redirect("/");
  }

  const look = shop ? equippedItems(shop) : null;
  const { progress, reward, activity, focus, sheets } = overview;
  const season = seasonOverview.season;
  const seasonXp = seasonOverview.selfXp;
  const bossBoard = bossBoardRaw.slice(0, 3);
  const peakMinutes = Math.max(1, ...activity.map((day) => day.minutes));
  const activeSheets = sheets
    .filter((sheet) => sheet.total > 0 && sheet.done < sheet.total)
    .slice(0, 3);
  const sheetList = activeSheets.length > 0 ? activeSheets : sheets.slice(0, 3);

  return (
    <div className="space-y-5">
      <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-5 sm:p-6">
        {shop && (look?.banner || shop.custom.bannerAccent) && (
          <div className="mb-4">
            <PlayerBanner state={shop} />
          </div>
        )}

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            {shop ? (
              <PlayerAvatar
                state={shop}
                fallback={student.display_name.slice(0, 1).toUpperCase()}
              />
            ) : (
              <span
                aria-hidden="true"
                className="grid size-12 shrink-0 place-items-center rounded-2xl bg-ember-400/15 text-lg font-semibold text-ember-200"
              >
                {student.display_name.slice(0, 1).toUpperCase()}
              </span>
            )}
            <div>
              <p className="text-lg font-semibold text-white">{student.display_name}</p>
              {(shop?.custom.title ?? look?.title?.name) && (
                <p className="mt-0.5 text-[0.65rem] uppercase tracking-[0.2em] text-ember-300">
                  {shop?.custom.title ?? look?.title?.name}
                </p>
              )}
              <p className="mt-0.5 text-sm text-white/50">
                Level {progress.level} · {progress.rank}
              </p>
              {overview.prestige > 0 && (
                <p className="mt-1 text-xs text-white/40">
                  Prestige {overview.prestige} of 5 · {overview.prestige} star
                  {overview.prestige === 1 ? "" : "s"}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-white/10 bg-ink-900/60 px-3 py-1.5 text-white/60">
              {overview.streak} day streak
            </span>
            {overview.comboDays > 1 && (
              <span className="rounded-full border border-white/10 bg-ink-900/60 px-3 py-1.5 text-white/60">
                {overview.comboDays} day combo · ×{overview.comboMultiplier.toFixed(1)} quests
              </span>
            )}
            <span className="rounded-full border border-white/10 bg-ink-900/60 px-3 py-1.5 text-white/60">
              ×{overview.multiplier.toFixed(1)} XP
            </span>
            <span className="rounded-full border border-ember-400/25 bg-ember-400/10 px-3 py-1.5 text-ember-200">
              {overview.stars} stars
            </span>
            {look?.skin && (
              <span className="rounded-full border border-white/10 bg-ink-900/60 px-3 py-1.5 text-white/60">
                {look.skin.name}
              </span>
            )}
          </div>
        </div>

        <div className="mt-5">
          <div className="flex items-center justify-between gap-3 text-xs text-white/45">
            <span>
              {progress.xpIntoLevel} / {progress.nextLevelXp - progress.levelStartXp} XP into level{" "}
              {progress.level}
            </span>
            <span>{progress.xpToNextLevel > 0 ? `${progress.xpToNextLevel} XP to go` : "Max level"}</span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-ember-500 via-ember-400 to-ember-300"
              style={{ width: `${Math.round(progress.progress * 100)}%` }}
            />
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[0.65rem] uppercase tracking-[0.22em] text-ember-400">
              {season.name}
            </span>
            <span className="rounded-full border border-white/10 bg-ink-900/60 px-2.5 py-1 text-xs text-white/50">
              Tier {seasonProgress(seasonXp).tier + 1} of {SEASON_TIERS}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-amber-300"
                style={{
                  width: `${Math.round(seasonProgress(seasonXp).progress * 100)}%`,
                }}
              />
            </div>
            <p className="mt-1.5 text-xs text-white/40">
              {seasonXp} / 5000 season XP · {seasonOverview.daysLeft} day{seasonOverview.daysLeft === 1 ? "" : "s"} left
            </p>
          </div>
          <Link
            href={getSeasonTabHref()}
            className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            Season home
          </Link>
        </div>
      </section>

      {prestigeState &&
        (prestigeState.level >= PRESTIGE_LEVEL || prestigeState.event) && (
          <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-lg">
                <h2 className="font-display text-xl text-white">Prestige</h2>
                <p className="mt-1 text-sm leading-relaxed text-white/50">
                  {prestigeState.level >= PRESTIGE_LEVEL
                    ? `Level ${PRESTIGE_LEVEL} is the top. Spend ${PRESTIGE_STARS} stars to start the desk again and keep the badge.`
                    : "A recent prestige is still open for a week."}{" "}
                  Prestige {prestigeState.count} of {PRESTIGE_MAX}.
                </p>
              </div>

              {prestigeState.event ? (
                <form action={undoPrestigeAction}>
                  <button
                    type="submit"
                    className="rounded-xl border border-white/15 px-4 py-2 text-sm text-white/75 transition hover:bg-white/10 hover:text-white"
                  >
                    Undo prestige
                  </button>
                  <p className="mt-1.5 max-w-[14rem] text-right text-[0.65rem] text-white/35">
                    Restores your XP and {prestigeState.event.starsSpent} stars until{" "}
                    {prestigeState.event.undoEndsAt}.
                  </p>
                </form>
              ) : prestigeState.eligible ? (
                <form action={prestigeAction}>
                  <button
                    type="submit"
                    className="rounded-xl bg-ember-400 px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-ember-300"
                  >
                    Prestige for {PRESTIGE_STARS} stars
                  </button>
                </form>
              ) : (
                <span className="rounded-xl border border-white/10 px-4 py-2 text-sm text-white/45">
                  {prestigeState.count >= PRESTIGE_MAX
                    ? "All five prestiges done"
                    : `Needs ${PRESTIGE_STARS} stars`}
                </span>
              )}
            </div>
          </section>
        )}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          label="XP today"
          value={`${overview.todayXp}/${overview.dailyCap}`}
          hint={overview.todayXp >= overview.dailyCap ? "Cap reached — see you tomorrow" : "Resets at midnight"}
        />
        <Tile label="Streak" value={`${overview.streak} days`} hint={`Best ${overview.longestStreak}`} />
        <Tile label="Stars" value={`${overview.stars}`} hint="One star per 10 granted XP" />
        <Tile
          label="Focus today"
          value={`${focus.minutes} min`}
          hint={`${focus.sessions} session${focus.sessions === 1 ? "" : "s"}`}
        />
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-xl text-white">Daily reward</h2>
              <p className="mt-1 text-xs text-white/45">
                Day {reward.cycleDay} of {reward.days.length} · {reward.stars} stars
              </p>
            </div>
            {reward.claimable ? (
              <form action={claimDailyRewardAction}>
                <button
                  type="submit"
                  className="rounded-xl bg-ember-400 px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-ember-300"
                >
                  Claim {reward.stars} stars
                </button>
              </form>
            ) : (
              <span className="rounded-xl border border-white/10 px-4 py-2 text-sm text-white/45">
                Claimed today
              </span>
            )}
          </div>

          <ol className="mt-4 grid grid-cols-7 gap-1.5">
            {reward.days.map((day) => (
              <li
                key={day.day}
                className={`rounded-xl border px-1 py-2 text-center ${
                  day.state === "today"
                    ? "border-ember-400/50 bg-ember-400/10"
                    : day.state === "claimed"
                      ? "border-white/15 bg-white/[0.06]"
                      : "border-white/10 bg-ink-900/50"
                }`}
              >
                <p className="text-[0.6rem] uppercase tracking-wider text-white/35">D{day.day}</p>
                <p
                  className={`mt-1 text-sm font-semibold ${
                    day.state === "upcoming" ? "text-white/40" : "text-white"
                  }`}
                >
                  {day.stars}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-xl text-white">Today&rsquo;s focus</h2>
              <p className="mt-1 text-xs text-white/45">
                {focus.minutes > 0
                  ? `${focus.minutes} minutes across ${focus.sessions} session${focus.sessions === 1 ? "" : "s"}`
                  : "No focus session logged yet today"}
              </p>
            </div>
            <Link
              href="/focus"
              className="rounded-xl border border-white/15 px-3 py-2 text-sm text-white/70 transition hover:bg-white/10 hover:text-white"
            >
              Focus room
            </Link>
          </div>

          <div className="mt-5 flex items-end gap-2">
            {activity.map((day) => {
              const height = Math.round((day.minutes / peakMinutes) * 100);
              return (
                <div key={day.date} className="flex flex-1 flex-col items-center gap-1.5">
                  <div className="flex h-20 w-full items-end">
                    <div
                      className={`w-full rounded-t-md ${
                        day.minutes > 0 ? "bg-ember-400/60" : "bg-white/[0.07]"
                      }`}
                      style={{ height: `${Math.max(day.minutes > 0 ? 8 : 4, height)}%` }}
                    />
                  </div>
                  <span className="text-[0.6rem] uppercase tracking-wide text-white/35">
                    {day.label.slice(0, 1)}
                  </span>
                  <span className="text-[0.6rem] text-white/30">{day.minutes}</span>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[0.65rem] text-white/30">Focus minutes over the last seven days.</p>
        </section>
      </div>

      <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-white">Sheets in play</h2>
            <p className="mt-1 text-xs text-white/45">The work behind your XP.</p>
          </div>
          <Link href="/sheets" className="text-sm text-ember-300 transition hover:text-ember-200">
            All sheets
          </Link>
        </div>

        {sheetList.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-white/15 p-6 text-center">
            <p className="text-sm text-white/55">No sheets yet. Create one to start earning.</p>
          </div>
        ) : (
          <ul className="mt-4 space-y-2">
            {sheetList.map((sheet) => {
              const percent =
                sheet.total > 0 ? Math.round((sheet.done / sheet.total) * 100) : 0;
              return (
                <li
                  key={sheet.id}
                  className="rounded-2xl border border-white/10 bg-ink-900/60 px-4 py-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-white/85">{sheet.title}</p>
                      <p className="text-[0.65rem] uppercase tracking-wider text-white/35">
                        {sheet.subject}
                      </p>
                    </div>
                    <p className="text-xs text-white/45">
                      {sheet.done}/{sheet.total}
                    </p>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-emerald-400" style={{ width: `${percent}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {bossBoard.length > 0 && (
        <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-xl text-white">Boss board</h2>
              <p className="mt-1 text-xs text-white/45">
                Each sheet is a boss. Finish its topics to take it down.
              </p>
            </div>
            <Link
              href="/arena/progress"
              className="text-sm text-ember-300 transition hover:text-ember-200"
            >
              Full map
            </Link>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {bossBoard.map((boss) => (
              <BossCard key={boss.bossId} boss={boss} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
