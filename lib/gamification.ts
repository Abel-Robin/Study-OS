/**
 * The numbers the gamification rules are tuned with. Everything here is safe to
 * import from server components; nothing in this file reads the database.
 */

/**
 * Combo: consecutive days that each end with a completed daily quest claimed.
 * Checked from the highest tier down. A missed day resets the count to one.
 */
export const COMBO_TIERS: readonly { days: number; multiplier: number }[] = [
  { days: 7, multiplier: 1.5 },
  { days: 5, multiplier: 1.3 },
  { days: 3, multiplier: 1.2 },
  { days: 2, multiplier: 1.1 },
];

/** Streak and combo stack, but never past a doubled quest reward. */
export const MULTIPLIER_CAP = 2;

/** A weekly group raid: one finished topic per member, per point of the goal. */
export const RAID = {
  topicsPerMember: 5,
  rewardXp: 40,
  rewardStars: 20,
} as const;

export const BOSS_REVIVAL = {
  paidPerSeason: 3,
  rewardXp: 25,
  rewardStars: 10,
} as const;
