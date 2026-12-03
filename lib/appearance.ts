import "server-only";

import { runSql, runSqlOne } from "./db";

/**
 * Per-student branding and profile fields. Empty columns mean "use the built-in
 * default", so clearing an input in Settings restores the original look.
 */
export interface Appearance {
  brandMark: string | null;
  brandName: string | null;
  brandTagline: string | null;
  brandTitle: string | null;
  profileTitle: string | null;
  avatarGlyph: string | null;
  avatarAccent: string | null;
  bannerAccent: string | null;
}

export const APPEARANCE_DEFAULTS = {
  brandMark: "S",
  brandName: "Study OS",
  brandTitle: "Study OS",
} as const;

const HEX = /^#[0-9a-f]{6}$/i;

function text(value: unknown, max: number): string | null {
  const trimmed = String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
  return trimmed ? trimmed.slice(0, max) : null;
}

function colour(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  return HEX.test(raw) ? raw.toLowerCase() : null;
}

/** Form input order matches the columns; absent or blank fields reset to null. */
export function appearanceFromForm(formData: FormData): Appearance {
  return {
    brandMark: text(formData.get("brandMark"), 3),
    brandName: text(formData.get("brandName"), 40),
    brandTagline: text(formData.get("brandTagline"), 80),
    brandTitle: text(formData.get("brandTitle"), 60),
    profileTitle: text(formData.get("profileTitle"), 40),
    avatarGlyph: text(formData.get("avatarGlyph"), 4),
    avatarAccent: colour(formData.get("avatarAccent")),
    bannerAccent: colour(formData.get("bannerAccent")),
  };
}

export async function readAppearance(studentId: string): Promise<Appearance | null> {
  const row = (await runSqlOne<{
    brand_mark: string | null;
    brand_name: string | null;
    brand_tagline: string | null;
    brand_title: string | null;
    profile_title: string | null;
    avatar_glyph: string | null;
    avatar_accent: string | null;
    banner_accent: string | null;
  }>(
    `SELECT brand_mark, brand_name, brand_tagline, brand_title,
            profile_title, avatar_glyph, avatar_accent, banner_accent
       FROM students WHERE id = ?`,
    [studentId],
  )) as
    | {
        brand_mark: string | null;
        brand_name: string | null;
        brand_tagline: string | null;
        brand_title: string | null;
        profile_title: string | null;
        avatar_glyph: string | null;
        avatar_accent: string | null;
        banner_accent: string | null;
      }
    | undefined;

  if (!row) return null;

  return {
    brandMark: row.brand_mark,
    brandName: row.brand_name,
    brandTagline: row.brand_tagline,
    brandTitle: row.brand_title,
    profileTitle: row.profile_title,
    avatarGlyph: row.avatar_glyph,
    avatarAccent: row.avatar_accent,
    bannerAccent: row.banner_accent,
  };
}

export async function saveAppearance(studentId: string, look: Appearance): Promise<void> {
  await runSql(
    `UPDATE students
        SET brand_mark = ?, brand_name = ?, brand_tagline = ?, brand_title = ?,
            profile_title = ?, avatar_glyph = ?, avatar_accent = ?, banner_accent = ?
      WHERE id = ?`,
    [
      look.brandMark,
      look.brandName,
      look.brandTagline,
      look.brandTitle,
      look.profileTitle,
      look.avatarGlyph,
      look.avatarAccent,
      look.bannerAccent,
      studentId,
    ],
  );
}

/** The browser tab title, falling back to the brand name and then the default. */
export function tabTitle(look: Appearance | null): string {
  return look?.brandTitle ?? look?.brandName ?? APPEARANCE_DEFAULTS.brandTitle;
}
