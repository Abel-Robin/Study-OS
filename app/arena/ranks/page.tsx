import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createDuelAction, respondDuelAction } from "@/app/actions/duels";
import { setGroupVisibilityAction } from "@/app/actions/ranks";
import { formatDateLabel } from "@/lib/quests";
import {
  DUEL_REWARD_STARS,
  DUEL_REWARD_XP,
  getGroupBoards,
  getMyDuels,
  getSeasonStandings,
  settleDueDuels,
  type DuelView,
  type RankRow,
} from "@/lib/ranks";
import { SEASON_TIERS, SEASON_TIER_XP } from "@/lib/seasons";
import { getStudent, readSessionCookie } from "@/lib/session";

function RankLine({ row }: { row: RankRow }) {
  return (
    <div
      className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${
        row.isSelf
          ? "border-ember-400/25 bg-ember-400/[0.07]"
          : "border-white/10 bg-ink-900/50"
      }`}
    >
      <span className="w-5 shrink-0 text-center text-xs tabular-nums text-white/40">
        {row.rank ?? "–"}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm text-white/85">
        {row.name}
        {row.isSelf && <span className="ml-1 text-xs text-white/35">(you)</span>}
      </span>
      {row.hidden && (
        <span className="shrink-0 rounded-full border border-white/10 px-2 py-0.5 text-[0.6rem] uppercase tracking-wider text-white/35">
          Hidden
        </span>
      )}
      <span className="shrink-0 text-xs tabular-nums text-white/50">{row.xp} XP</span>
    </div>
  );
}

function Board({ top, pinned }: { top: RankRow[]; pinned: RankRow | null }) {
  return (
    <div>
      {top.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-xs text-white/40">
          Nobody is showing on the board yet. XP arrives as you study.
        </p>
      ) : (
        <div className="space-y-1.5">
          {top.map((row) => (
            <RankLine key={row.studentId} row={row} />
          ))}
        </div>
      )}

      {pinned && (
        <div className="mt-2 border-t border-dashed border-white/10 pt-2">
          <p className="mb-1.5 text-[0.6rem] uppercase tracking-[0.2em] text-white/35">
            Your place
          </p>
          <RankLine row={pinned} />
        </div>
      )}
    </div>
  );
}

function resultLabel(duel: DuelView): string {
  switch (duel.outcome) {
    case "win":
      return "Won";
    case "loss":
      return "Lost";
    case "tie":
      return "Level";
    case "live":
      return "Live";
    case "declined":
      return "Declined";
    case "cancelled":
      return "Cancelled";
    default:
      return duel.isChallenger ? "Waiting on them" : "Invite";
  }
}

const RESULT_STYLES: Record<string, string> = {
  Won: "border-emerald-400/35 bg-emerald-400/10 text-emerald-200",
  Lost: "border-white/15 bg-white/[0.05] text-white/55",
  Level: "border-sky-400/30 bg-sky-400/10 text-sky-200",
  Live: "border-ember-400/35 bg-ember-400/10 text-ember-200",
};

function DuelCard({ duel }: { duel: DuelView }) {
  const label = resultLabel(duel);
  const opponent = duel.isChallenger ? duel.opponentName : duel.challengerName;
  const played = duel.startDate && duel.endDate;

  return (
    <li className="rounded-2xl border border-white/10 bg-ink-900/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">vs {opponent}</p>
          <p className="mt-0.5 text-[0.65rem] uppercase tracking-wider text-white/35">
            {duel.groupName}
            {played ? ` · ${formatDateLabel(duel.startDate)} – ${formatDateLabel(duel.endDate)}` : ""}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider ${
            RESULT_STYLES[label] ?? "border-white/15 bg-white/[0.05] text-white/55"
          }`}
        >
          {label}
        </span>
      </div>

      {played && (
        <p className="mt-2 text-xs tabular-nums text-white/45">
          You {duel.myXp} XP · {opponent} {duel.theirXp} XP
        </p>
      )}

      {duel.status === "pending" && !duel.isChallenger && (
        <div className="mt-3 flex gap-2">
          <form action={respondDuelAction}>
            <input type="hidden" name="duelId" value={duel.id} />
            <input type="hidden" name="accept" value="1" />
            <button
              type="submit"
              className="rounded-xl bg-ember-400 px-3 py-1.5 text-xs font-semibold text-ink-950 transition hover:bg-ember-300"
            >
              Accept
            </button>
          </form>
          <form action={respondDuelAction}>
            <input type="hidden" name="duelId" value={duel.id} />
            <input type="hidden" name="accept" value="0" />
            <button
              type="submit"
              className="rounded-xl border border-white/15 px-3 py-1.5 text-xs text-white/70 transition hover:bg-white/10 hover:text-white"
            >
              Decline
            </button>
          </form>
        </div>
      )}
    </li>
  );
}

export default async function ArenaRanksPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  // Closes any duel whose week is over before the history is read.
  await settleDueDuels();

  const [boards, duels, standings] = await Promise.all([
    getGroupBoards(student.id),
    getMyDuels(student.id),
    getSeasonStandings(student.id),
  ]);

  const invites = duels.filter((duel) => duel.status === "pending" && !duel.isChallenger);
  const live = duels.filter((duel) => duel.status === "active");
  const finished = duels.filter(
    (duel) =>
      duel.status === "completed" ||
      duel.status === "declined" ||
      (duel.status === "pending" && duel.isChallenger),
  );

  const visible = student.show_on_leaderboard === 1;
  const challengeable = boards.filter(
    (board) => board.members.some((member) => member.id !== student.id),
  );
  const seasonPercent = Math.min(
    100,
    Math.round((standings.selfXp / (SEASON_TIERS * SEASON_TIER_XP)) * 100),
  );

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl">
            <h2 className="font-display text-xl text-white">Your groups, this week</h2>
            <p className="mt-1 text-sm leading-relaxed text-white/50">
              Ranked by XP actually credited this week. Only the top five and your own place
              are shown — never a whole roster, never a global board.
            </p>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <form action={setGroupVisibilityAction}>
              <input type="hidden" name="visible" value={visible ? "0" : "1"} />
              <button
                type="submit"
                className="rounded-xl border border-white/15 px-3 py-2 text-sm text-white/70 transition hover:bg-white/10 hover:text-white"
              >
                {visible ? "Hide me from group boards" : "Show me on group boards"}
              </button>
            </form>
            <p className="text-xs text-white/35">
              {visible
                ? "You are visible to your groups."
                : "You are hidden. Your own row still shows here."}
            </p>
          </div>
        </div>

        {boards.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-white/15 p-6 text-center">
            <p className="text-sm text-white/55">
              Ranks live inside a group. Join one and your week shows up here.
            </p>
            <Link
              href="/groups"
              className="mt-2 inline-block text-sm text-ember-300 transition hover:text-ember-200"
            >
              Go to groups
            </Link>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {boards.map((board) => (
              <article
                key={board.groupId}
                className="rounded-2xl border border-white/10 bg-white/[0.02] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="truncate text-sm font-semibold text-white">{board.groupName}</h3>
                  <p className="text-xs text-white/35">
                    {board.memberCount} {board.memberCount === 1 ? "member" : "members"}
                  </p>
                </div>
                <div className="mt-3">
                  <Board top={board.top} pinned={board.pinned} />
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-white">Duels</h2>
            <p className="mt-1 text-sm text-white/50">
              Seven days, counted in XP. The higher total takes {DUEL_REWARD_XP} XP and{" "}
              {DUEL_REWARD_STARS} stars; a level duel pays nobody.
            </p>
          </div>
          <p className="text-xs text-white/35">No entry fee, no streak to lose.</p>
        </div>

        {challengeable.length > 0 && (
          <form
            action={createDuelAction}
            className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center"
          >
            <label htmlFor="duelOpponent" className="sr-only">
              Who to challenge
            </label>
            <select
              id="duelOpponent"
              name="opponent"
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            >
              {challengeable.map((board) => (
                <optgroup key={board.groupId} label={board.groupName}>
                  {board.members
                    .filter((member) => member.id !== student.id)
                    .map((member) => (
                      <option key={`${board.groupId}:${member.id}`} value={`${board.groupId}:${member.id}`}>
                        {member.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
            <button
              type="submit"
              className="rounded-xl border border-white/15 px-4 py-2 text-sm text-white/75 transition hover:bg-white/10 hover:text-white"
            >
              Send challenge
            </button>
          </form>
        )}

        {invites.length > 0 && (
          <div className="mt-4">
            <p className="text-[0.65rem] uppercase tracking-[0.2em] text-ember-300">
              Waiting on you
            </p>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {invites.map((duel) => (
                <DuelCard key={duel.id} duel={duel} />
              ))}
            </ul>
          </div>
        )}

        {live.length > 0 && (
          <div className="mt-4">
            <p className="text-[0.65rem] uppercase tracking-[0.2em] text-white/40">In play</p>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {live.map((duel) => (
                <DuelCard key={duel.id} duel={duel} />
              ))}
            </ul>
          </div>
        )}

        {finished.length > 0 && (
          <div className="mt-4">
            <p className="text-[0.65rem] uppercase tracking-[0.2em] text-white/40">History</p>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {finished.map((duel) => (
                <DuelCard key={duel.id} duel={duel} />
              ))}
            </ul>
          </div>
        )}

        {duels.length === 0 && (
          <div className="mt-4 rounded-2xl border border-dashed border-white/15 p-6 text-center">
            <p className="text-sm text-white/55">
              {challengeable.length > 0
                ? "No duels yet. Challenge someone here and the week does the counting."
                : "Duels happen inside a group. Join one with someone else to start."}
            </p>
          </div>
        )}
      </section>

      <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-white">{standings.season.name}</h2>
            <p className="mt-1 text-sm text-white/50">
              {formatDateLabel(standings.season.startDate)} –{" "}
              {formatDateLabel(standings.season.endDate)} · eight weeks, twenty tiers of{" "}
              {SEASON_TIER_XP} season XP.
            </p>
          </div>
          <p className="text-xs text-white/45">
            Tier {standings.selfProgress.tier} of {SEASON_TIERS} · {standings.selfXp} season XP
          </p>
        </div>

        <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-ember-500 via-ember-400 to-ember-300"
            style={{ width: `${seasonPercent}%` }}
          />
        </div>
        <p className="mt-1.5 text-xs text-white/35">
          {standings.selfProgress.tier >= SEASON_TIERS
            ? "Every tier reached — the rest of the season is yours."
            : `${standings.selfProgress.intoTier} of ${SEASON_TIER_XP} XP into tier ${
                standings.selfProgress.tier + 1
              }.`}
        </p>

        <div className="mt-4">
          {boards.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-xs text-white/40">
              Season standings appear once you share a group.
            </p>
          ) : (
            <Board top={standings.top} pinned={standings.pinned} />
          )}
        </div>
        <p className="mt-3 text-xs leading-relaxed text-white/30">
          Only your own groups count here. Nobody outside them can see your season, and hiding
          yourself hides you from both boards at once.
        </p>
      </section>
    </div>
  );
}
