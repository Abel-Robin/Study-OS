export type TopicStatus = "not_started" | "in_progress" | "needs_revision" | "done";

export type QuestKind = "daily" | "weekly" | "monthly" | "quarterly";

export type QuestDifficulty = "easy" | "medium" | "stretch";

export interface Student {
  id: string;
  display_name: string;
  class_level: string;
  created_at: string;
  xp: number;
  streak: number;
  longest_streak: number;
  stars_balance: number;
  show_on_leaderboard: number;
  quiet_mode: number;
  streak_freezes: number;
  prestige_count: number;
  hide_game: number;
  combo_days: number;
  combo_last_date: string | null;
  last_exported_at: string | null;
  /** Editable appearance; null means the built-in default. */
  brand_mark?: string | null;
  brand_name?: string | null;
  brand_tagline?: string | null;
  brand_title?: string | null;
  profile_title?: string | null;
  avatar_glyph?: string | null;
  avatar_accent?: string | null;
  banner_accent?: string | null;
}

export interface QuestView {
  id: string;
  kind: QuestKind;
  difficulty: QuestDifficulty;
  description: string;
  target: number;
  progress: number;
  rewardXp: number;
  rewardStars: number;
  completed: boolean;
  completedAt: string | null;
}

export interface QuestTierView {
  kind: QuestKind;
  label: string;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  quests: QuestView[];
}

export interface AchievementSummary {
  key: string;
  title: string;
  days: number;
  xp: number;
  stars: number;
}

export interface AwardQuestResult {
  ok: boolean;
  reason: string | null;
  xp: number;
  stars: number;
  achievementXp: number;
  achievementStars: number;
  achievements: AchievementSummary[];
  alreadyCompleted: boolean;
}

export interface FocusSessionResult {
  ok: boolean;
  reason: string | null;
  minutes: number;
  xp: number;
  stars: number;
  multiplier: number;
  streak: number;
  longestStreak: number;
  /** Streak freezes spent to cover the days missed since the last session. */
  freezesUsed: number;
  level: number;
  rank: string;
  achievements: AchievementSummary[];
}
