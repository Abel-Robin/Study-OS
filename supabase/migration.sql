drop table if exists students cascade;
drop table if exists sheets cascade;
drop table if exists topics cascade;
drop table if exists focus_sessions cascade;
drop table if exists xp_events cascade;
drop table if exists daily_quests cascade;
drop table if exists weekly_quests cascade;
drop table if exists monthly_quests cascade;
drop table if exists quarterly_quests cascade;
drop table if exists achievements cascade;
drop table if exists star_events cascade;
drop table if exists inventory cascade;
drop table if exists equipped cascade;
drop table if exists bosses cascade;
drop table if exists daily_claims cascade;
drop table if exists companions cascade;
drop table if exists groups cascade;
drop table if exists group_members cascade;
drop table if exists group_messages cascade;
drop table if exists group_raids cascade;
drop table if exists raid_contributions cascade;
drop table if exists duels cascade;
drop table if exists flashcards cascade;
drop table if exists attempts cascade;
drop table if exists flashcard_reviews cascade;
drop table if exists quest_offers cascade;
drop table if exists flashcard_due_snapshots cascade;
drop table if exists seasons cascade;
drop table if exists season_progress cascade;
drop table if exists prestige_events cascade;
drop table if exists xp_bank cascade;

-- Study OS: initial PostgreSQL schema (migrated from SQLite)

create table if not exists students (
  id text primary key,
  display_name text not null,
  class_level text not null default 'Class 12',
  created_at text not null,
  xp integer not null default 0,
  streak integer not null default 0,
  longest_streak integer not null default 0,
  stars_balance integer not null default 0,
  show_on_leaderboard integer not null default 1,
  quiet_mode integer not null default 0,
  streak_freezes integer not null default 0,
  last_exported_at text,
  prestige_count integer not null default 0,
  combo_days integer not null default 0,
  combo_last_date text,
  hide_game integer not null default 0
);

create table if not exists sheets (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  subject text not null,
  title text not null,
  exam_date text,
  created_at text not null
);

create table if not exists topics (
  id text primary key,
  sheet_id text not null references sheets(id) on delete cascade,
  title text not null,
  status text not null default 'not_started' check (status in ('not_started','in_progress','needs_revision','done')),
  updated_at text not null
);

create table if not exists focus_sessions (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  minutes integer not null,
  started_at text not null
);

create table if not exists xp_events (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  amount integer not null,
  reason text not null,
  created_at text not null,
  kind text,
  base_amount integer,
  multiplier double precision,
  ref_type text,
  ref_id text,
  note text
);

create table if not exists daily_quests (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  difficulty text not null check (difficulty in ('easy','medium','stretch')),
  description text not null,
  target integer not null,
  reward_xp integer not null,
  reward_stars integer not null,
  completed integer not null default 0,
  completed_at text,
  period_start text not null,
  period_end text not null,
  quest_key text
);

create table if not exists weekly_quests (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  difficulty text not null check (difficulty in ('easy','medium','stretch')),
  description text not null,
  target integer not null,
  reward_xp integer not null,
  reward_stars integer not null,
  completed integer not null default 0,
  completed_at text,
  period_start text not null,
  period_end text not null,
  quest_key text
);

create table if not exists monthly_quests (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  difficulty text not null check (difficulty in ('easy','medium','stretch')),
  description text not null,
  target integer not null,
  reward_xp integer not null,
  reward_stars integer not null,
  completed integer not null default 0,
  completed_at text,
  period_start text not null,
  period_end text not null,
  quest_key text
);

create table if not exists quarterly_quests (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  difficulty text not null check (difficulty in ('easy','medium','stretch')),
  description text not null,
  target integer not null,
  reward_xp integer not null,
  reward_stars integer not null,
  completed integer not null default 0,
  completed_at text,
  period_start text not null,
  period_end text not null,
  quest_key text
);

create table if not exists achievements (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  badge_key text not null,
  tier text not null,
  title text not null,
  description text not null,
  xp_awarded integer not null,
  stars_awarded integer not null,
  unlocked_at text not null
);

create table if not exists star_events (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  amount integer not null,
  reason text not null,
  ref_type text,
  ref_id text,
  created_at text not null
);

create table if not exists inventory (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  item_key text not null,
  acquired_at text not null,
  unique (student_id, item_key)
);

create table if not exists equipped (
  student_id text primary key references students(id) on delete cascade,
  avatar_key text,
  title_key text,
  frame_key text,
  banner_key text,
  companion_skin text,
  updated_at text not null
);

create table if not exists bosses (
  id text primary key,
  sheet_id text not null unique references sheets(id) on delete cascade,
  student_id text not null references students(id) on delete cascade,
  name text not null,
  max_hp integer not null,
  defeated_at text,
  created_at text not null,
  revival_count integer not null default 0,
  revivals_paid_this_season integer not null default 0,
  last_revived_at text,
  last_revival_season text,
  state text not null default 'active'
);

create table if not exists daily_claims (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  claim_date text not null,
  cycle_day integer not null,
  stars integer not null,
  created_at text not null,
  unique (student_id, claim_date)
);

create table if not exists companions (
  student_id text primary key references students(id) on delete cascade,
  name text not null,
  skin text not null default 'ember',
  created_at text not null
);

create table if not exists groups (
  id text primary key,
  name text not null,
  invite_code text not null unique,
  owner_id text not null references students(id) on delete cascade,
  created_at text not null
);

create table if not exists group_members (
  group_id text not null references groups(id) on delete cascade,
  student_id text not null references students(id) on delete cascade,
  joined_at text not null,
  primary key (group_id, student_id)
);

create table if not exists group_messages (
  id text primary key,
  group_id text not null references groups(id) on delete cascade,
  student_id text not null references students(id) on delete cascade,
  body text not null,
  created_at text not null
);

create table if not exists group_raids (
  id text primary key,
  group_id text not null references groups(id) on delete cascade,
  week_start text not null,
  target integer not null,
  created_at text not null,
  unique (group_id, week_start)
);

create table if not exists raid_contributions (
  raid_id text not null references group_raids(id) on delete cascade,
  student_id text not null references students(id) on delete cascade,
  topics integer not null default 0,
  claimed_at text,
  primary key (raid_id, student_id)
);

create table if not exists duels (
  id text primary key,
  group_id text not null references groups(id) on delete cascade,
  challenger_id text not null references students(id) on delete cascade,
  opponent_id text references students(id) on delete set null,
  opponent_name text,
  status text not null default 'pending' check (status in ('pending','active','completed','declined','cancelled')),
  start_date text,
  end_date text,
  created_at text not null,
  settled_at text
);

create table if not exists flashcards (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  sheet_id text not null references sheets(id) on delete cascade,
  topic_id text references topics(id) on delete set null,
  front text not null,
  back text not null,
  box integer not null default 1,
  due_at text not null,
  last_reviewed_at text,
  review_count integer not null default 0,
  created_at text not null
);

create table if not exists attempts (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  sheet_id text not null references sheets(id) on delete cascade,
  label text not null,
  score integer not null,
  out_of integer not null,
  taken_at text not null,
  note text,
  created_at text not null
);

create table if not exists flashcard_reviews (
  id text primary key,
  card_id text not null references flashcards(id) on delete cascade,
  student_id text not null references students(id) on delete cascade,
  reviewed_at text not null,
  rating text not null check (rating in ('again','good','easy')),
  box_before integer not null,
  box_after integer not null,
  day text not null
);

create table if not exists quest_offers (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  day text not null,
  band text not null,
  quest_slug text not null
);

create table if not exists flashcard_due_snapshots (
  student_id text not null references students(id) on delete cascade,
  day text not null,
  sheet_id text not null references sheets(id) on delete cascade,
  primary key (student_id, day, sheet_id)
);

create table if not exists seasons (
  id text primary key,
  number integer not null unique,
  name text not null,
  start_date text not null,
  end_date text not null
);

create table if not exists season_progress (
  student_id text not null references students(id) on delete cascade,
  season_id text not null references seasons(id) on delete cascade,
  season_xp integer not null default 0,
  primary key (student_id, season_id)
);

create table if not exists prestige_events (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  xp_before integer not null,
  stars_spent integer not null,
  created_at text not null,
  undone_at text
);

create table if not exists xp_bank (
  id text primary key,
  student_id text not null references students(id) on delete cascade,
  amount integer not null,
  available_date text not null,
  reason text not null,
  ref_type text,
  ref_id text,
  created_at text not null,
  paid_at text
);

-- Indexes
create index if not exists idx_xp_events_student_time on xp_events(student_id, created_at);
create index if not exists idx_xp_events_student_ref on xp_events(student_id, ref_type, ref_id);
create index if not exists idx_star_events_student_time on star_events(student_id, created_at);
create index if not exists idx_star_events_student_ref on star_events(student_id, ref_type, ref_id);
create index if not exists idx_focus_sessions_student_time on focus_sessions(student_id, started_at);
create index if not exists idx_group_messages_group_time on group_messages(group_id, created_at);
create index if not exists idx_group_members_student on group_members(student_id);
create index if not exists idx_xp_bank_student_due on xp_bank(student_id, available_date, paid_at);
create index if not exists idx_prestige_events_student on prestige_events(student_id, created_at);
create index if not exists idx_attempts_student_time on attempts(student_id, taken_at desc);
create index if not exists idx_attempts_sheet_time on attempts(sheet_id, taken_at desc);
create index if not exists idx_flashcards_student_sheet on flashcards(student_id, sheet_id);
create index if not exists idx_flashcards_due on flashcards(student_id, due_at);
create unique index if not exists idx_flashcard_reviews_card_day on flashcard_reviews(card_id, day);
create index if not exists idx_flashcard_reviews_student_due on flashcard_reviews(student_id, reviewed_at);
create unique index if not exists idx_quest_offers_student_day_band on quest_offers(student_id, day, band);
create unique index if not exists idx_achievements_student_badge on achievements(student_id, badge_key);

create unique index if not exists idx_daily_quests_quest_slot on daily_quests(student_id, period_start, difficulty) where quest_key is not null;
create unique index if not exists idx_weekly_quests_quest_slot on weekly_quests(student_id, period_start, difficulty) where quest_key is not null;
create unique index if not exists idx_monthly_quests_quest_slot on monthly_quests(student_id, period_start, difficulty) where quest_key is not null;
create unique index if not exists idx_quarterly_quests_quest_slot on quarterly_quests(student_id, period_start, difficulty) where quest_key is not null;

-- Enable RLS on all tables (deny-all for anon/authenticated; service role bypasses)
alter table students enable row level security;
alter table sheets enable row level security;
alter table topics enable row level security;
alter table focus_sessions enable row level security;
alter table xp_events enable row level security;
alter table daily_quests enable row level security;
alter table weekly_quests enable row level security;
alter table monthly_quests enable row level security;
alter table quarterly_quests enable row level security;
alter table achievements enable row level security;
alter table star_events enable row level security;
alter table inventory enable row level security;
alter table equipped enable row level security;
alter table bosses enable row level security;
alter table daily_claims enable row level security;
alter table companions enable row level security;
alter table groups enable row level security;
alter table group_members enable row level security;
alter table group_messages enable row level security;
alter table group_raids enable row level security;
alter table raid_contributions enable row level security;
alter table duels enable row level security;
alter table flashcards enable row level security;
alter table attempts enable row level security;
alter table flashcard_reviews enable row level security;
alter table quest_offers enable row level security;
alter table flashcard_due_snapshots enable row level security;
alter table seasons enable row level security;
alter table season_progress enable row level security;
alter table prestige_events enable row level security;
alter table xp_bank enable row level security;
-- Editable branding and profile look. Every column is nullable: null means the
-- built-in default, so clearing a field in Settings restores the original.
alter table students add column if not exists brand_mark text;
alter table students add column if not exists brand_name text;
alter table students add column if not exists brand_tagline text;
alter table students add column if not exists brand_title text;
alter table students add column if not exists profile_title text;
alter table students add column if not exists avatar_glyph text;
alter table students add column if not exists avatar_accent text;
alter table students add column if not exists banner_accent text;
