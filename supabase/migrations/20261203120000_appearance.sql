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
