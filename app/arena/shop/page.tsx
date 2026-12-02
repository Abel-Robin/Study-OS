import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  buyShopItemAction,
  buyStreakFreezeAction,
  equipShopItemAction,
} from "@/app/actions/shop";
import { getStudent, readSessionCookie } from "@/lib/session";
import { getCurrentSeason } from "@/lib/seasons";
import {
  CATEGORY_LABELS,
  findShopItem,
  getShopState,
  STREAK_FREEZE_MAX,
  STREAK_FREEZE_PRICE,
  type ShopCategory,
  type ShopItemView,
} from "@/lib/shop";

const SECTIONS: { category: ShopCategory; blurb: string }[] = [
  { category: "avatar", blurb: "Six are free. The rest cost a small handful of stars." },
  { category: "title", blurb: "One line under your name. Purely for you." },
  { category: "frame", blurb: "A ring around your avatar, checked to keep text readable." },
  { category: "banner", blurb: "The strip behind your name. Same readability check." },
  { category: "skin", blurb: "A different coat for your companion." },
];

function Preview({ item }: { item: ShopItemView }) {
  const accent = item.accent ?? "#ffb457";

  if (item.category === "banner") {
    return (
      <div
        className="h-12 w-full rounded-xl border border-white/10"
        style={{
          background: `linear-gradient(120deg, ${item.surface ?? "#101a2b"} 0%, ${
            item.surface ?? "#101a2b"
          } 45%, ${accent}33 100%)`,
        }}
      />
    );
  }

  if (item.category === "frame") {
    return (
      <div
        className="grid size-12 place-items-center rounded-full border-2 bg-ink-900 text-sm text-white/60"
        style={{ borderColor: accent, backgroundColor: item.surface ?? "#101a2b" }}
      >
        ◆
      </div>
    );
  }

  if (item.category === "avatar") {
    return (
      <div
        className="grid size-12 place-items-center rounded-full border border-white/15 bg-ink-900 text-lg"
        style={{ color: accent }}
      >
        {item.glyph ?? "◆"}
      </div>
    );
  }

  if (item.category === "skin") {
    return (
      <div
        className="grid size-12 place-items-center rounded-full text-lg"
        style={{ backgroundColor: `${accent}22`, color: accent }}
      >
        ◕
      </div>
    );
  }

  return (
    <p className="font-display text-base text-white/90" style={{ color: accent }}>
      {item.name}
    </p>
  );
}

function ItemCard({ item, seasonalNow = false }: { item: ShopItemView; seasonalNow?: boolean }) {
  const displayPrice = seasonalNow && item.seasonalPrice != null ? item.seasonalPrice : item.price;
  return (
    <article className="flex flex-col justify-between rounded-2xl border border-white/10 bg-ink-900/60 p-4">
      <div>
        <Preview item={item} />
        <p className="mt-3 text-sm font-semibold text-white">{item.name}</p>
        <p className="mt-1 text-xs leading-relaxed text-white/45">{item.description}</p>
        {item.seasonal && item.requiredTier != null && (
          <p className="mt-1 text-[0.65rem] text-white/35">Tier {item.requiredTier}+</p>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-xs text-white/50">
          {item.equipped ? "Worn" : item.owned ? "Owned" : displayPrice === 0 ? "Free" : `${displayPrice} stars`}
        </span>

        {item.equipped ? (
          <span className="rounded-xl border border-ember-400/30 bg-ember-400/10 px-3 py-1.5 text-xs text-ember-200">
            Equipped
          </span>
        ) : item.owned ? (
          <form action={equipShopItemAction}>
            <input type="hidden" name="itemKey" value={item.key} />
            <button
              type="submit"
              className="rounded-xl border border-white/15 px-3 py-1.5 text-xs text-white/75 transition hover:bg-white/10 hover:text-white"
            >
              Equip
            </button>
          </form>
        ) : (
          <form action={buyShopItemAction}>
            <input type="hidden" name="itemKey" value={item.key} />
            <button
              type="submit"
              disabled={!item.affordable}
              className="rounded-xl bg-ember-400 px-3 py-1.5 text-xs font-semibold text-ink-950 transition hover:bg-ember-300 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/35"
            >
              {displayPrice === 0 ? "Get" : item.affordable ? "Buy" : "Need stars"}
            </button>
          </form>
        )}
      </div>
    </article>
  );
}

export default async function ArenaShopPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const [shop, season] = await Promise.all([
    getShopState(student.id),
    getCurrentSeason(new Date()),
  ]);
  if (!shop) {
    redirect("/");
  }
  const seasonalItems = shop.items.filter(
    (item) => item.seasonal && item.introducedSeason === season.number,
  );

  const wornNames = [
    shop.equipped.title,
    shop.equipped.avatar,
    shop.equipped.frame,
    shop.equipped.banner,
    shop.equipped.skin,
  ]
    .filter((key): key is string => Boolean(key))
    .map((key) => findShopItem(key)?.name ?? key);

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl text-white">Shop</h2>
            <p className="mt-1 text-sm text-white/50">
              Fixed prices, always in stock. Nothing here ever expires.
            </p>
            <p className="mt-2 text-xs text-white/40">
              {wornNames.length > 0 ? `Wearing: ${wornNames.join(" · ")}` : "Wearing nothing yet."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-ember-400/25 bg-ember-400/10 px-3 py-1.5 text-ember-200">
              {shop.stars} stars
            </span>
            <span className="rounded-full border border-white/10 bg-ink-900/60 px-3 py-1.5 text-white/60">
              {shop.freezes}/{STREAK_FREEZE_MAX} streak freezes
            </span>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-ink-900/60 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-white">Streak freeze</p>
            <p className="mt-0.5 text-xs text-white/45">
              Spent automatically when you miss a day, keeping the streak alive. You can hold{" "}
              {STREAK_FREEZE_MAX}, and one freeze covers one missed day.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-white/50">{STREAK_FREEZE_PRICE} stars</span>
            <form action={buyStreakFreezeAction}>
              <button
                type="submit"
                disabled={shop.freezes >= STREAK_FREEZE_MAX || shop.stars < STREAK_FREEZE_PRICE}
                className="rounded-xl bg-ember-400 px-3.5 py-1.5 text-xs font-semibold text-ink-950 transition hover:bg-ember-300 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/35"
              >
                {shop.freezes >= STREAK_FREEZE_MAX ? "Full" : "Buy one"}
              </button>
            </form>
          </div>
        </div>
      </section>

      {seasonalItems.length > 0 && (
        <section>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h3 className="font-display text-lg text-white">Seasonal</h3>
            <p className="text-xs text-white/35">This season only, at a discount.</p>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {seasonalItems.map((item) => (
              <ItemCard key={item.key} item={item} seasonalNow />
            ))}
          </div>
        </section>
      )}

      {SECTIONS.map((section) => {
        const items = shop.items.filter((item) => item.category === section.category);
        if (items.length === 0) return null;

        return (
          <section key={section.category}>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h3 className="font-display text-lg text-white">
                {CATEGORY_LABELS[section.category]}
              </h3>
              <p className="text-xs text-white/35">{section.blurb}</p>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {items.map((item) => (
                <ItemCard key={item.key} item={item} />
              ))}
            </div>
          </section>
        );
      })}

      <p className="text-xs leading-relaxed text-white/30">
        Stars come from granted XP, quests, badges and beaten bosses. Equipped items show on your
        Arena card; everything you buy stays yours for good.
      </p>
    </div>
  );
}
