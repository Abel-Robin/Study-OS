import "server-only";

import { randomUUID } from "node:crypto";
import { db } from "./db";
import { contrastRatio, meetsTextContrast, TEXT_COLOR } from "./contrast";
import { toDateTime } from "./quests";

export type ShopCategory = "avatar" | "title" | "frame" | "banner" | "skin";

export interface ShopItem {
  key: string;
  category: ShopCategory;
  name: string;
  description: string;
  price: number;
  glyph?: string;
  accent?: string;
  surface?: string;
}

export const STREAK_FREEZE_PRICE = 100;
export const STREAK_FREEZE_MAX = 3;

const SAFE_SURFACE = "#101a2b";

/**
 * Frames and banners carry their own surface because text sits on them. A
 * surface that would fail the 4.5:1 text contrast check falls back to the
 * house ink tone instead of shipping something unreadable.
 */
function withSurface(item: ShopItem): ShopItem {
  if (!item.surface || meetsTextContrast(item.surface)) return item;
  return { ...item, surface: SAFE_SURFACE };
}

export const SHOP_ITEMS: readonly ShopItem[] = (
  [
    // Twelve avatars, six of them free.
    { key: "avatar_ember", category: "avatar", name: "Ember", description: "The house mark.", price: 0, glyph: "◆", accent: "#ffb457" },
    { key: "avatar_ink", category: "avatar", name: "Ink", description: "A quiet circle.", price: 0, glyph: "●", accent: "#cbd5e1" },
    { key: "avatar_page", category: "avatar", name: "Page", description: "A blank sheet.", price: 0, glyph: "▭", accent: "#e2e8f0" },
    { key: "avatar_lamp", category: "avatar", name: "Lamp", description: "Light on the desk.", price: 0, glyph: "✦", accent: "#ffd9a3" },
    { key: "avatar_leaf", category: "avatar", name: "Leaf", description: "Something growing.", price: 0, glyph: "❧", accent: "#5eead4" },
    { key: "avatar_wave", category: "avatar", name: "Wave", description: "Steady rhythm.", price: 0, glyph: "≈", accent: "#93c5fd" },
    { key: "avatar_peak", category: "avatar", name: "Peak", description: "The top of the chapter.", price: 40, glyph: "▲", accent: "#ffb457" },
    { key: "avatar_orbit", category: "avatar", name: "Orbit", description: "Round again.", price: 40, glyph: "◐", accent: "#a5b4fc" },
    { key: "avatar_star", category: "avatar", name: "Star", description: "For the long nights.", price: 60, glyph: "✶", accent: "#ffd9a3" },
    { key: "avatar_hex", category: "avatar", name: "Hex", description: "Chemistry brained.", price: 60, glyph: "⬢", accent: "#5eead4" },
    { key: "avatar_moon", category: "avatar", name: "Moon", description: "Late but awake.", price: 80, glyph: "☾", accent: "#c7d2fe" },
    { key: "avatar_spark", category: "avatar", name: "Spark", description: "A small start.", price: 80, glyph: "✜", accent: "#f79526" },

    // Eight titles.
    { key: "title_night_scholar", category: "title", name: "Night Scholar", description: "Earned the quiet hours.", price: 80 },
    { key: "title_steady_hand", category: "title", name: "Steady Hand", description: "No dramatics, just work.", price: 80 },
    { key: "title_chapter_closer", category: "title", name: "Chapter Closer", description: "Finishes what it starts.", price: 100 },
    { key: "title_quiet_storm", category: "title", name: "Quiet Storm", description: "Calm on the outside.", price: 100 },
    { key: "title_margin_walker", category: "title", name: "Margin Walker", description: "Lives in the annotations.", price: 120 },
    { key: "title_unhurried", category: "title", name: "The Unhurried", description: "Fast is not the point.", price: 120 },
    { key: "title_long_game", category: "title", name: "Long Game", description: "Thinking in months.", price: 150 },
    { key: "title_luminary", category: "title", name: "Luminary", description: "A light for the group.", price: 200 },

    // Six frames.
    { key: "frame_ember", category: "frame", name: "Ember Rim", description: "Warm edge.", price: 100, accent: "#ffb457", surface: "#101a2b" },
    { key: "frame_mint", category: "frame", name: "Mint Edge", description: "Cool edge.", price: 100, accent: "#5eead4", surface: "#0b1220" },
    { key: "frame_ink", category: "frame", name: "Ink Line", description: "Barely there.", price: 120, accent: "#cbd5e1", surface: "#080d17" },
    { key: "frame_gold", category: "frame", name: "Gold Leaf", description: "Saved for the finish.", price: 160, accent: "#ffd9a3", surface: "#17233a" },
    { key: "frame_slate", category: "frame", name: "Slate Halo", description: "Muted and steady.", price: 140, accent: "#94a3b8", surface: "#101a2b" },
    { key: "frame_dawn", category: "frame", name: "Dawn Ring", description: "For early starts.", price: 200, accent: "#f79526", surface: "#101a2b" },

    // Eight banners.
    { key: "banner_first_light", category: "banner", name: "First Light", description: "The desk at 6am.", price: 80, accent: "#ffb457", surface: "#1c1408" },
    { key: "banner_deep_ink", category: "banner", name: "Deep Ink", description: "Night reading.", price: 80, accent: "#5eead4", surface: "#0b1220" },
    { key: "banner_lamp", category: "banner", name: "Study Lamp", description: "One warm circle.", price: 100, accent: "#ffd9a3", surface: "#241a10" },
    { key: "banner_cold_morning", category: "banner", name: "Cold Morning", description: "Window open.", price: 100, accent: "#93c5fd", surface: "#0f1a24" },
    { key: "banner_library", category: "banner", name: "Library", description: "Paper and quiet.", price: 120, accent: "#e7c9a0", surface: "#1a1410" },
    { key: "banner_rain", category: "banner", name: "Rain Window", description: "The good kind of stuck.", price: 120, accent: "#a5b4fc", surface: "#101a24" },
    { key: "banner_late_bus", category: "banner", name: "Late Bus", description: "Home after revision.", price: 140, accent: "#cbd5e1", surface: "#12161c" },
    { key: "banner_quiet_gold", category: "banner", name: "Quiet Gold", description: "Reserved.", price: 160, accent: "#ffd9a3", surface: "#1a1608" },

    // Two companion skins.
    { key: "skin_mint", category: "skin", name: "Mint Companion", description: "Cooler company.", price: 250, accent: "#5eead4", surface: "#0b1220" },
    { key: "skin_frost", category: "skin", name: "Frost Companion", description: "For the last stretch.", price: 250, accent: "#93c5fd", surface: "#0f1a24" },
  ] satisfies ShopItem[]
).map(withSurface);

export const CATEGORY_LABELS: Record<ShopCategory, string> = {
  avatar: "Avatars",
  title: "Titles",
  frame: "Frames",
  banner: "Banners",
  skin: "Companion skins",
};

export const CATEGORY_SLOTS: Record<ShopCategory, string> = {
  avatar: "avatar_key",
  title: "title_key",
  frame: "frame_key",
  banner: "banner_key",
  skin: "companion_skin",
};

export function findShopItem(key: string): ShopItem | undefined {
  return SHOP_ITEMS.find((item) => item.key === key);
}

/** The measured contrast of a frame or banner surface against body text. */
export function surfaceContrast(item: ShopItem): number | null {
  if (!item.surface) return null;
  return Math.round(contrastRatio(item.surface, TEXT_COLOR) * 10) / 10;
}

export function categoryOf(key: string): ShopCategory | null {
  return findShopItem(key)?.category ?? null;
}

export interface EquippedView {
  avatar: string | null;
  title: string | null;
  frame: string | null;
  banner: string | null;
  skin: string | null;
}

export interface ShopItemView extends ShopItem {
  owned: boolean;
  equipped: boolean;
  affordable: boolean;
}

export interface ShopState {
  stars: number;
  freezes: number;
  items: ShopItemView[];
  equipped: EquippedView;
}

const EQUIPPED_COLUMNS: Record<ShopCategory, keyof EquippedView> = {
  avatar: "avatar",
  title: "title",
  frame: "frame",
  banner: "banner",
  skin: "skin",
};

export function getShopState(studentId: string): ShopState | null {
  const student = db
    .prepare("SELECT stars_balance, streak_freezes FROM students WHERE id = ?")
    .get(studentId) as { stars_balance: number; streak_freezes: number } | undefined;

  if (!student) return null;

  const owned = new Set(
    (
      db.prepare("SELECT item_key FROM inventory WHERE student_id = ?").all(studentId) as {
        item_key: string;
      }[]
    ).map((row) => row.item_key),
  );

  const row = db
    .prepare(
      "SELECT avatar_key, title_key, frame_key, banner_key, companion_skin FROM equipped WHERE student_id = ?",
    )
    .get(studentId) as
    | {
        avatar_key: string | null;
        title_key: string | null;
        frame_key: string | null;
        banner_key: string | null;
        companion_skin: string | null;
      }
    | undefined;

  const equipped: EquippedView = {
    avatar: row?.avatar_key ?? null,
    title: row?.title_key ?? null,
    frame: row?.frame_key ?? null,
    banner: row?.banner_key ?? null,
    skin: row?.companion_skin ?? null,
  };

  return {
    stars: student.stars_balance,
    freezes: student.streak_freezes,
    equipped,
    items: SHOP_ITEMS.map((item) => {
      const isOwned = owned.has(item.key);
      return {
        ...item,
        owned: isOwned,
        equipped: isOwned && equipped[EQUIPPED_COLUMNS[item.category]] === item.key,
        affordable: student.stars_balance >= item.price,
      };
    }),
  };
}

export interface ShopResult {
  ok: boolean;
  reason: string | null;
  stars: number;
}

/** Buys an item once. Stars leave the balance in the same transaction. */
export function buyShopItem(
  studentId: string,
  key: string,
  now: Date = new Date(),
): ShopResult {
  const item = findShopItem(key);
  if (!item) return { ok: false, reason: "That item is not in the shop.", stars: 0 };

  const run = db.transaction((): ShopResult => {
    const student = db
      .prepare("SELECT stars_balance FROM students WHERE id = ?")
      .get(studentId) as { stars_balance: number } | undefined;
    if (!student) return { ok: false, reason: "No desk found.", stars: 0 };

    if (student.stars_balance < item.price) {
      return { ok: false, reason: "Not enough stars yet.", stars: student.stars_balance };
    }

    const insert = db
      .prepare(
        `INSERT OR IGNORE INTO inventory (id, student_id, item_key, acquired_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(randomUUID(), studentId, item.key, toDateTime(now));

    if (insert.changes === 0) {
      return { ok: false, reason: "You already own that.", stars: student.stars_balance };
    }

    if (item.price > 0) {
      db.prepare("UPDATE students SET stars_balance = stars_balance - ? WHERE id = ?").run(
        item.price,
        studentId,
      );
      db.prepare(
        `INSERT INTO star_events (id, student_id, amount, reason, ref_type, ref_id, created_at)
         VALUES (?, ?, ?, ?, 'shop', ?, ?)`,
      ).run(randomUUID(), studentId, -item.price, `shop:${item.key}`, item.key, toDateTime(now));
    }

    return { ok: true, reason: null, stars: student.stars_balance - item.price };
  });

  return run();
}

/** Equips an item the student owns into its slot. */
export function equipShopItem(studentId: string, key: string, now: Date = new Date()): ShopResult {
  const item = findShopItem(key);
  if (!item) return { ok: false, reason: "That item is not in the shop.", stars: 0 };

  const column = CATEGORY_SLOTS[item.category];

  const run = db.transaction((): ShopResult => {
    const student = db
      .prepare("SELECT stars_balance FROM students WHERE id = ?")
      .get(studentId) as { stars_balance: number } | undefined;
    if (!student) return { ok: false, reason: "No desk found.", stars: 0 };

    const owned = db
      .prepare("SELECT 1 AS owned FROM inventory WHERE student_id = ? AND item_key = ?")
      .get(studentId, item.key);
    if (!owned) return { ok: false, reason: "Buy it first.", stars: student.stars_balance };

    db.prepare(
      `INSERT INTO equipped (student_id, updated_at) VALUES (?, ?)
       ON CONFLICT(student_id) DO NOTHING`,
    ).run(studentId, toDateTime(now));

    db.prepare(`UPDATE equipped SET ${column} = ?, updated_at = ? WHERE student_id = ?`).run(
      item.key,
      toDateTime(now),
      studentId,
    );

    return { ok: true, reason: null, stars: student.stars_balance };
  });

  return run();
}

export interface FreezeResult {
  ok: boolean;
  reason: string | null;
  freezes: number;
  stars: number;
}

/** Buys a streak freeze, up to three held at once. */
export function buyStreakFreeze(studentId: string, now: Date = new Date()): FreezeResult {
  const run = db.transaction((): FreezeResult => {
    const student = db
      .prepare("SELECT stars_balance, streak_freezes FROM students WHERE id = ?")
      .get(studentId) as { stars_balance: number; streak_freezes: number } | undefined;

    if (!student) {
      return { ok: false, reason: "No desk found.", freezes: 0, stars: 0 };
    }
    if (student.streak_freezes >= STREAK_FREEZE_MAX) {
      return {
        ok: false,
        reason: `You already hold ${STREAK_FREEZE_MAX}.`,
        freezes: student.streak_freezes,
        stars: student.stars_balance,
      };
    }
    if (student.stars_balance < STREAK_FREEZE_PRICE) {
      return {
        ok: false,
        reason: "Not enough stars yet.",
        freezes: student.streak_freezes,
        stars: student.stars_balance,
      };
    }

    db.prepare(
      "UPDATE students SET stars_balance = stars_balance - ?, streak_freezes = streak_freezes + 1 WHERE id = ?",
    ).run(STREAK_FREEZE_PRICE, studentId);

    db.prepare(
      `INSERT INTO star_events (id, student_id, amount, reason, ref_type, ref_id, created_at)
       VALUES (?, ?, ?, 'shop:streak_freeze', 'streak_freeze', NULL, ?)`,
    ).run(randomUUID(), studentId, -STREAK_FREEZE_PRICE, toDateTime(now));

    return {
      ok: true,
      reason: null,
      freezes: student.streak_freezes + 1,
      stars: student.stars_balance - STREAK_FREEZE_PRICE,
    };
  });

  return run();
}
