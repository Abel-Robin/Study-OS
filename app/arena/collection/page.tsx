import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  equippedItems,
  LOOK_SLOTS,
  PlayerAvatar,
  PlayerBanner,
} from "@/components/arena/player-look";
import { getBadgeCollection, type BadgeTier, type BadgeTrackView } from "@/lib/badges";
import { getStudent, readSessionCookie } from "@/lib/session";
import { getShopState } from "@/lib/shop";

const TIER_LABELS: Record<BadgeTier, string> = {
  bronze: "Bronze",
  silver: "Silver",
  gold: "Gold",
};

const TIER_STYLES: Record<BadgeTier, string> = {
  bronze: "border-amber-600/40 bg-amber-600/10 text-amber-200",
  silver: "border-slate-300/40 bg-slate-300/10 text-slate-100",
  gold: "border-yellow-400/40 bg-yellow-400/10 text-yellow-100",
};

function TrackCard({ track }: { track: BadgeTrackView }) {
  if (!track.revealed) {
    return (
      <article className="rounded-2xl border border-dashed border-white/15 bg-ink-900/40 p-4">
        <p className="text-sm font-semibold text-white/50">Hidden badge</p>
        <p className="mt-1 text-xs text-white/35">
          One of three quiet ones. It shows itself when it happens.
        </p>
      </article>
    );
  }

  const nextTarget = track.nextTarget;
  const shown = nextTarget === null ? track.value : Math.min(track.value, nextTarget);
  const percent =
    nextTarget === null ? 100 : Math.round((shown / Math.max(1, nextTarget)) * 100);

  return (
    <article className="rounded-2xl border border-white/10 bg-ink-900/60 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">{track.name}</p>
          <p className="mt-1 text-xs leading-relaxed text-white/45">{track.description}</p>
        </div>
        <p className="shrink-0 text-xs tabular-nums text-white/45">
          {nextTarget === null ? "Complete" : `${shown}/${nextTarget}`}
        </p>
      </div>

      <div className="mt-3 flex gap-1.5">
        {track.tiers.map((tier) => (
          <span
            key={tier.tier}
            className={`rounded-full border px-2 py-0.5 text-[0.6rem] uppercase tracking-wider ${
              tier.unlocked ? TIER_STYLES[tier.tier] : "border-white/10 text-white/25"
            }`}
          >
            {TIER_LABELS[tier.tier]}
          </span>
        ))}
      </div>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div
          className={`h-full rounded-full ${
            nextTarget === null ? "bg-emerald-400" : "bg-gradient-to-r from-ember-500 to-ember-300"
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
    </article>
  );
}

export default async function ArenaCollectionPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const collection = getBadgeCollection(student.id);
  const tracks = collection.tracks.filter((track) => track.revealed);
  const hiddenLocked = collection.tracks.length - tracks.length;

  const shop = getShopState(student.id);
  const look = shop ? equippedItems(shop) : null;
  const lookNames = [
    look?.avatar,
    look?.title,
    look?.frame,
    look?.banner,
    look?.skin,
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-white">Your look</h2>
            <p className="mt-1 text-sm text-white/50">
              What is equipped right now, exactly as the Arena card shows it.
            </p>
          </div>
          <Link href="/arena/shop" className="text-sm text-ember-300 transition hover:text-ember-200">
            Shop
          </Link>
        </div>

        {shop && look?.banner && (
          <div className="mt-4">
            <PlayerBanner state={shop} />
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-4">
          {shop ? (
            <PlayerAvatar
              state={shop}
              fallback={student.display_name.slice(0, 1).toUpperCase()}
              className="size-14"
              textClassName="text-xl"
            />
          ) : null}
          <div>
            <p className="text-base font-semibold text-white">{student.display_name}</p>
            <p className="mt-0.5 text-xs uppercase tracking-[0.2em] text-ember-300">
              {look?.title?.name ?? "No title equipped"}
            </p>
          </div>
        </div>

        <dl className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {LOOK_SLOTS.map((slot, index) => (
            <div
              key={slot.key}
              className="rounded-2xl border border-white/10 bg-ink-900/60 px-3 py-2"
            >
              <dt className="text-[0.6rem] uppercase tracking-[0.2em] text-white/35">
                {slot.label}
              </dt>
              <dd
                className={`mt-0.5 truncate text-xs ${
                  lookNames[index] ? "text-white/80" : "text-white/35"
                }`}
              >
                {lookNames[index]?.name ?? "Not equipped"}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-white">Badges</h2>
            <p className="mt-1 text-sm text-white/50">
              Eight tracks, three tiers each. They open themselves as your work adds up.
            </p>
          </div>
          <p className="text-xs text-white/45">
            {collection.unlockedCount} of {collection.totalCount} earned
            {hiddenLocked > 0
              ? ` · ${hiddenLocked} hidden ${hiddenLocked === 1 ? "badge" : "badges"} still quiet`
              : ""}
          </p>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {tracks.map((track) => (
            <TrackCard key={track.key} track={track} />
          ))}
          {Array.from({ length: hiddenLocked }).map((_, index) => (
            <article
              key={`hidden-${index}`}
              className="rounded-2xl border border-dashed border-white/15 bg-ink-900/40 p-4"
            >
              <p className="text-sm font-semibold text-white/50">Hidden badge</p>
              <p className="mt-1 text-xs text-white/35">
                One of three quiet ones. It shows itself when it happens.
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-white">Trophies</h2>
            <p className="mt-1 text-sm text-white/50">
              One per boss you take down. Deleting its sheet gives it back.
            </p>
          </div>
          <Link href="/arena/progress" className="text-sm text-ember-300 transition hover:text-ember-200">
            Bosses
          </Link>
        </div>

        {collection.trophies.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-white/15 p-6 text-center">
            <p className="text-sm text-white/55">
              No trophies yet. Finish every topic on a sheet to beat its boss.
            </p>
          </div>
        ) : (
          <ul className="mt-4 space-y-2">
            {collection.trophies.map((trophy) => (
              <li
                key={trophy.key}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ember-400/20 bg-ember-400/[0.06] px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{trophy.boss}</p>
                  <p className="text-[0.65rem] uppercase tracking-wider text-white/40">
                    {trophy.subject} · {trophy.sheet}
                  </p>
                </div>
                <p className="text-xs text-white/40">Taken {trophy.acquiredAt.slice(0, 10)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-xs leading-relaxed text-white/30">
        Titles, frames, banners and avatars arrive with the Shop; everything you earn here is kept
        whether or not you ever open it.
      </p>
    </div>
  );
}
