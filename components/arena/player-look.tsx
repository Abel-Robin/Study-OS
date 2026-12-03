import { findShopItem, type ShopState } from "@/lib/shop";

export const LOOK_SLOTS = [
  { key: "avatar", label: "Avatar" },
  { key: "title", label: "Title" },
  { key: "frame", label: "Frame" },
  { key: "banner", label: "Banner" },
  { key: "skin", label: "Companion" },
] as const;

export function equippedItems(state: ShopState) {
  return {
    avatar: state.equipped.avatar ? findShopItem(state.equipped.avatar) : null,
    title: state.equipped.title ? findShopItem(state.equipped.title) : null,
    frame: state.equipped.frame ? findShopItem(state.equipped.frame) : null,
    banner: state.equipped.banner ? findShopItem(state.equipped.banner) : null,
    skin: state.equipped.skin ? findShopItem(state.equipped.skin) : null,
  };
}

/** The avatar with its equipped frame ring and avatar glyph. Without a frame it keeps the squared-off shape used elsewhere in the app. */
export function PlayerAvatar({
  state,
  fallback,
  className = "size-12",
  textClassName = "text-lg",
}: {
  state: ShopState;
  fallback: string;
  className?: string;
  textClassName?: string;
}) {
  const { avatar, frame } = equippedItems(state);

  return (
    <span
      aria-hidden="true"
              className={`grid shrink-0 place-items-center border-2 font-semibold ${
          frame ? "rounded-full" : "rounded-2xl"
        } ${className} ${textClassName}`}
      style={{
        borderColor: frame?.accent ?? "rgba(255,180,87,0.35)",
        backgroundColor: frame?.surface ?? "#101a2b",
        color: state.custom?.accent ?? avatar?.accent ?? "#ffd9a3",
      }}
    >
      {state.custom?.glyph ?? avatar?.glyph ?? fallback}
    </span>
  );
}

/**
 * The banner strip behind the name: the equipped shop banner, a custom colour
 * from Settings, or both (the custom colour wins for the accent).
 */
export function PlayerBanner({ state }: { state: ShopState }) {
  const { banner } = equippedItems(state);
  const customAccent = state.custom?.bannerAccent ?? null;
  if (!banner && !customAccent) return null;

  const surface = banner?.surface ?? "#101a2b";

  return (
    <div
      aria-hidden="true"
      className="h-14 w-full rounded-2xl border border-white/10"
      style={{
        background: `linear-gradient(115deg, ${surface} 0%, ${surface} 40%, ${
          customAccent ?? banner?.accent ?? "#ffb457"
        }40 100%)`,
      }}
    />
  );
}
