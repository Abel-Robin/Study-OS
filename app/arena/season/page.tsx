import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getStudent, readSessionCookie } from "@/lib/session";
import { getSeasonOverview } from "@/lib/seasons";
import { formatDateLabel } from "@/lib/quests";

const TIER_COLORS: Record<string, string> = {
  1: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  2: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  3: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  4: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  5: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  6: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  7: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  8: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  9: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  10: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  11: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  12: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  13: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  14: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  15: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  16: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  17: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  18: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  19: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  20: "border-amber-400/40 bg-amber-400/10 text-amber-200",
};

export default async function SeasonPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const overview = await getSeasonOverview(student.id);
  if (!overview) {
    redirect("/arena");
  }

  const { season, selfXp, selfTier, selfIntoTier, selfProgress, seasonLengthDays, daysLeft, discountItems } =
    overview;

  const daysElapsed = seasonLengthDays - daysLeft;

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[0.65rem] uppercase tracking-[0.22em] text-ember-400">{season.name}</p>
            <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">{season.name}</h1>
            <p className="mt-2 text-sm text-white/50">
              {formatDateLabel(season.startDate)} – {formatDateLabel(season.endDate)} · eight weeks, twenty tiers of 250 season XP.
            </p>
          </div>
          <div className="text-right text-xs text-white/45">
            <p className="font-semibold text-white">{selfTier} of 20</p>
            <p>tiers reached</p>
          </div>
        </div>

        <div className="mt-5">
          <div className="flex items-center justify-between gap-3 text-xs text-white/45">
            <span>
              {selfIntoTier} of 250 XP into tier {selfTier + 1}
            </span>
            <span>{selfProgress >= 1 ? "Max tier" : `${Math.round((1 - selfProgress) * 100)}% to go`}</span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-ember-500 via-ember-400 to-ember-300"
              style={{ width: `${Math.round(selfProgress * 100)}%` }}
            />
          </div>
        </div>

        <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <li className="rounded-2xl border border-white/10 bg-ink-900/60 px-4 py-3">
            <p className="text-[0.65rem] uppercase tracking-[0.22em] text-white/40">Season XP</p>
            <p className="mt-1 text-2xl font-semibold text-white">{selfXp}</p>
          </li>
          <li className="rounded-2xl border border-white/10 bg-ink-900/60 px-4 py-3">
            <p className="text-[0.65rem] uppercase tracking-[0.22em] text-white/40">Tier</p>
            <p className="mt-1 text-2xl font-semibold text-white">{selfTier} / 20</p>
          </li>
          <li className="rounded-2xl border border-white/10 bg-ink-900/60 px-4 py-3">
            <p className="text-[0.65rem] uppercase tracking-[0.22em] text-white/40">Days elapsed</p>
            <p className="mt-1 text-2xl font-semibold text-white">{daysElapsed}</p>
            <p className="mt-1 text-xs text-white/40">of {seasonLengthDays}</p>
          </li>
          <li className="rounded-2xl border border-white/10 bg-ink-900/60 px-4 py-3">
            <p className="text-[0.65rem] uppercase tracking-[0.22em] text-white/40">Tiers reached</p>
            <p className="mt-1 text-2xl font-semibold text-white">{selfTier}</p>
            <p className="mt-1 text-xs text-white/40">of 20</p>
          </li>
          <li className="rounded-2xl border border-white/10 bg-ink-900/60 px-4 py-3">
            <p className="text-[0.65rem] uppercase tracking-[0.22em] text-white/40">Days left</p>
            <p className="mt-1 text-2xl font-semibold text-white">{daysLeft}</p>
          </li>
        </ul>
      </section>

      {discountItems.length > 0 && (
        <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-xl text-white">This season&rsquo;s discounts</h2>
              <p className="mt-1 text-xs text-white/45">
                These items are discounted for the rest of {season.name}. Grab them before the season ends.
              </p>
            </div>
            <Link href="/arena/shop" className="text-sm text-ember-300 transition hover:text-ember-200">
              Full shop
            </Link>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {discountItems.map((item) => {
              const color = TIER_COLORS[item.tierBadge ?? "1"] ?? "border-white/15 bg-white/[0.05] text-white/55";
              return (
                <div key={item.key} className="rounded-2xl border border-white/10 bg-ink-900/60 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-white">{item.name}</p>
                      <p className="mt-1 text-xs text-white/45">{item.description}</p>
                      <p className="mt-2 text-[0.65rem] uppercase tracking-wider text-white/35">{item.tierBadge}</p>
                    </div>
                    <Link
                      href={`/arena/shop`}
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wider ${color}`}
                    >
                      {item.tierBadge}
                    </Link>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <p className="text-xs text-white/50">
                      <span className="line-through text-white/30">{item.price} stars</span>
                      <span className="ml-2 text-ember-200 font-semibold">{item.seasonalPrice} stars</span>
                    </p>
                    <Link
                      href={`/arena/shop`}
                      className="rounded-xl bg-ember-400 px-3 py-1.5 text-xs font-semibold text-ink-950 transition hover:bg-ember-300"
                    >
                      View in shop
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <p className="text-xs leading-relaxed text-white/30">
        Season XP is the XP you earned this season. Your tier is worked out from it, so the count above is always
        the tier you have reached, and the discounts are your season-only deals at the tier they unlock at.
      </p>
    </div>
  );
}
