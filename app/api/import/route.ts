import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { runSql, runSqlOne, runSqlExec } from "@/lib/db";
import { createSessionCookieValue, SESSION_COOKIE, SESSION_MAX_AGE } from "@/lib/session";
import { findShopItem } from "@/lib/shop";

const REQUIRED_KEYS = [
  "format",
  "schema_version",
  "exported_at",
  "student",
  "sheets",
  "topics",
  "focus_sessions",
  "attempts",
  "flashcards",
  "flashcard_reviews",
  "xp_events",
  "star_events",
  "achievements",
  "inventory",
  "equipped",
  "bosses",
  "daily_claims",
  "quest_claims",
  "companions",
  "seasons",
  "prestige",
  "duels",
  "groups",
] as const;

const MAX_BYTES = 10 * 1024 * 1024;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asArrayObjects(value: unknown, name: string): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw new Error(`${name} must be an array.`);
  for (const row of value) {
    if (!isObject(row)) throw new Error(`${name} contains a row that is not an object.`);
  }
  return value as Record<string, unknown>[];
}

function newId(): string {
  return randomUUID();
}

export async function POST(request: Request) {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > MAX_BYTES) {
    return NextResponse.json({ error: "That file is too large." }, { status: 413 });
  }

  let raw = "";
  try {
    raw = await request.text();
  } catch {
    return NextResponse.json({ error: "That file is not a Study OS backup." }, { status: 400 });
  }

  if (raw.length > MAX_BYTES) {
    return NextResponse.json({ error: "That file is too large." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "That file is not a Study OS backup." }, { status: 400 });
  }

  if (!isObject(body)) {
    return NextResponse.json({ error: "That file is not a Study OS backup." }, { status: 400 });
  }

  for (const key of REQUIRED_KEYS) {
    if (!(key in body)) {
      return NextResponse.json({ error: "That file is not a Study OS backup." }, { status: 400 });
    }
  }
  for (const key of Object.keys(body)) {
    if (!REQUIRED_KEYS.includes(key as (typeof REQUIRED_KEYS)[number])) {
      return NextResponse.json({ error: "That file is not a Study OS backup." }, { status: 400 });
    }
  }

  if (body.format !== "study-os-export") {
    return NextResponse.json({ error: "That file is not a Study OS backup." }, { status: 400 });
  }

  const schemaVersion = Number(body.schema_version);
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1) {
    return NextResponse.json({ error: "That file is not a Study OS backup." }, { status: 400 });
  }
  if (schemaVersion > 1) {
    return NextResponse.json(
      { error: "This backup was made by a newer version of Study OS." },
      { status: 400 },
    );
  }

  const studentObj = body.student;
  if (!isObject(studentObj)) {
    return NextResponse.json({ error: "That file is not a Study OS backup." }, { status: 400 });
  }

  let sheets: Record<string, unknown>[];
  let topics: Record<string, unknown>[];
  let focusSessions: Record<string, unknown>[];
  let attempts: Record<string, unknown>[];
  let flashcards: Record<string, unknown>[];
  let flashcardReviews: Record<string, unknown>[];
  let xpEvents: Record<string, unknown>[];
  let starEvents: Record<string, unknown>[];
  let achievements: Record<string, unknown>[];
  let inventory: Record<string, unknown>[];
  let dailyClaims: Record<string, unknown>[];
  let questClaims: Record<string, unknown>[];
  let companions: Record<string, unknown>[];
  let seasons: Record<string, unknown>[];
  let prestige: Record<string, unknown>[];
  let duels: Record<string, unknown>[];
  let groups: Record<string, unknown>[];
  let equipped: Record<string, unknown>;
  let bosses: Record<string, unknown>[];

  try {
    sheets = asArrayObjects(body.sheets, "sheets");
    topics = asArrayObjects(body.topics, "topics");
    focusSessions = asArrayObjects(body.focus_sessions, "focus_sessions");
    attempts = asArrayObjects(body.attempts, "attempts");
    flashcards = asArrayObjects(body.flashcards, "flashcards");
    flashcardReviews = asArrayObjects(body.flashcard_reviews, "flashcard_reviews");
    xpEvents = asArrayObjects(body.xp_events, "xp_events");
    starEvents = asArrayObjects(body.star_events, "star_events");
    achievements = asArrayObjects(body.achievements, "achievements");
    inventory = asArrayObjects(body.inventory, "inventory");
    bosses = asArrayObjects(body.bosses, "bosses");
    dailyClaims = asArrayObjects(body.daily_claims, "daily_claims");
    questClaims = asArrayObjects(body.quest_claims, "quest_claims");
    companions = asArrayObjects(body.companions, "companions");
    seasons = asArrayObjects(body.seasons, "seasons");
    prestige = asArrayObjects(body.prestige, "prestige");
    duels = asArrayObjects(body.duels, "duels");
    groups = asArrayObjects(body.groups, "groups");
    if (!isObject(body.equipped)) throw new Error("equipped must be an object.");
    equipped = body.equipped as Record<string, unknown>;
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "That file is not a Study OS backup." },
      { status: 400 },
    );
  }

  const summary = {
    sheets: sheets.length,
    topics: topics.length,
    attempts: attempts.length,
    flashcards: flashcards.length,
    badges: achievements.length,
    xpEvents: xpEvents.length,
    totalXp: Number(studentObj.xp ?? 0),
    starBalance: Number(studentObj.stars_balance ?? 0),
    message:
      "A new desk will be created, your current desk is untouched, and the session will switch to the new desk on confirm.",
  };

  const confirm = Boolean((body as Record<string, unknown>).confirm);
  if (!confirm) {
    return NextResponse.json({ summary });
  }

  try {
    const result = await (async () => {
      // Determine new display name.
      const baseName = String(studentObj.display_name ?? "Restored desk").trim() || "Restored desk";
      let displayName = baseName;
      const exists = (await runSqlOne<{ seen: number }>(
        "SELECT 1 AS seen FROM students WHERE lower(display_name) = lower(?)",
        [displayName],
      )) as { seen: number } | undefined;
      if (exists) displayName = `${baseName} (restored)`;
      let suffix = 2;
      while (await runSqlOne<{ seen: number }>("SELECT 1 AS seen FROM students WHERE lower(display_name) = lower(?)", [displayName])) {
        displayName = `${baseName} (restored ${suffix})`;
        suffix += 1;
      }

      const newStudentId = newId();
      await runSqlExec(
        `INSERT INTO students
           (id, display_name, class_level, created_at, xp, streak, longest_streak, stars_balance,
            show_on_leaderboard, quiet_mode, streak_freezes, prestige_count, combo_days, combo_last_date,
            hide_game, last_exported_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        [
          newStudentId,
          displayName,
          String(studentObj.class_level ?? "Class 12"),
          String(studentObj.created_at ?? new Date().toISOString()),
          Number(studentObj.xp ?? 0),
          Number(studentObj.streak ?? 0),
          Number(studentObj.longest_streak ?? 0),
          Number(studentObj.stars_balance ?? 0),
          Number(studentObj.show_on_leaderboard ?? 1),
          Number(studentObj.quiet_mode ?? 0),
          Number(studentObj.streak_freezes ?? 0),
          Number(studentObj.prestige_count ?? 0),
          Number(studentObj.combo_days ?? 0),
          studentObj.combo_last_date ? String(studentObj.combo_last_date) : null,
          Number(studentObj.hide_game ?? 0),
        ],
      );

      const sheetIdMap = new Map<string, string>();
      for (const row of sheets) {
        const oldId = String(row.id ?? "");
        const newSheetId = newId();
        if (oldId) sheetIdMap.set(oldId, newSheetId);
        await runSqlExec(
          `INSERT INTO sheets (id, student_id, subject, title, exam_date, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            newSheetId,
            newStudentId,
            String(row.subject ?? ""),
            String(row.title ?? ""),
            row.exam_date ? String(row.exam_date) : null,
            String(row.created_at ?? new Date().toISOString()),
          ],
        );
      }

      const topicIdMap = new Map<string, string>();
      for (const row of topics) {
        const oldId = String(row.id ?? "");
        const newTopicId = newId();
        if (oldId) topicIdMap.set(oldId, newTopicId);
        const oldSheetId = String(row.sheet_id ?? "");
        const newSheetId = sheetIdMap.get(oldSheetId) ?? oldSheetId;
        await runSqlExec(
          `INSERT INTO topics (id, sheet_id, title, status, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
          [
            newTopicId,
            newSheetId,
            String(row.title ?? ""),
            String(row.status ?? "not_started"),
            String(row.updated_at ?? new Date().toISOString()),
          ],
        );
      }

      for (const row of focusSessions) {
        await runSqlExec(
          `INSERT INTO focus_sessions (id, student_id, minutes, started_at)
           VALUES (?, ?, ?, ?)`,
          [
            newId(),
            newStudentId,
            Number(row.minutes ?? 0),
            String(row.started_at ?? new Date().toISOString()),
          ],
        );
      }

      for (const row of attempts) {
        const oldSheetId = String(row.sheet_id ?? "");
        const newSheetId = sheetIdMap.get(oldSheetId) ?? oldSheetId;
        await runSqlExec(
          `INSERT INTO attempts (id, student_id, sheet_id, label, score, out_of, taken_at, note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId(),
            newStudentId,
            newSheetId,
            String(row.label ?? ""),
            Number(row.score ?? 0),
            Number(row.out_of ?? 1),
            String(row.taken_at ?? new Date().toISOString()),
            row.note ? String(row.note) : null,
            String(row.created_at ?? new Date().toISOString()),
          ],
        );
      }

      const flashcardIdMap = new Map<string, string>();
      for (const row of flashcards) {
        const oldId = String(row.id ?? "");
        const newCardId = newId();
        if (oldId) flashcardIdMap.set(oldId, newCardId);
        const oldSheetId = String(row.sheet_id ?? "");
        const newSheetId = sheetIdMap.get(oldSheetId) ?? oldSheetId;
        const oldTopicId = row.topic_id ? String(row.topic_id) : null;
        const newTopicId = oldTopicId ? topicIdMap.get(oldTopicId) ?? null : null;
        await runSqlExec(
          `INSERT INTO flashcards
             (id, student_id, sheet_id, topic_id, front, back, box, due_at, last_reviewed_at, review_count, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newCardId,
            newStudentId,
            newSheetId,
            newTopicId,
            String(row.front ?? ""),
            String(row.back ?? ""),
            Number(row.box ?? 1),
            String(row.due_at ?? new Date().toISOString()),
            row.last_reviewed_at ? String(row.last_reviewed_at) : null,
            Number(row.review_count ?? 0),
            String(row.created_at ?? new Date().toISOString()),
          ],
        );
      }

      for (const row of flashcardReviews) {
        const oldCardId = String(row.card_id ?? "");
        const newCardId = flashcardIdMap.get(oldCardId) ?? oldCardId;
        await runSqlExec(
          `INSERT INTO flashcard_reviews
             (id, card_id, student_id, reviewed_at, rating, box_before, box_after, day)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId(),
            newCardId,
            newStudentId,
            String(row.reviewed_at ?? new Date().toISOString()),
            String(row.rating ?? "good"),
            Number(row.box_before ?? 1),
            Number(row.box_after ?? 1),
            String(row.day ?? new Date().toISOString().slice(0, 10)),
          ],
        );
      }

      for (const row of xpEvents) {
        await runSqlExec(
          `INSERT INTO xp_events
             (id, student_id, amount, reason, created_at, kind, base_amount, multiplier, ref_type, ref_id, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId(),
            newStudentId,
            Number(row.amount ?? 0),
            String(row.reason ?? ""),
            String(row.created_at ?? new Date().toISOString()),
            row.kind ? String(row.kind) : null,
            row.base_amount !== undefined && row.base_amount !== null ? Number(row.base_amount) : null,
            row.multiplier !== undefined && row.multiplier !== null ? Number(row.multiplier) : null,
            row.ref_type ? String(row.ref_type) : null,
            row.ref_id ? String(row.ref_id) : null,
            row.note ? String(row.note) : null,
          ],
        );
      }

      for (const row of starEvents) {
        await runSqlExec(
          `INSERT INTO star_events (id, student_id, amount, reason, ref_type, ref_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            newId(),
            newStudentId,
            Number(row.amount ?? 0),
            String(row.reason ?? ""),
            row.ref_type ? String(row.ref_type) : null,
            row.ref_id ? String(row.ref_id) : null,
            String(row.created_at ?? new Date().toISOString()),
          ],
        );
      }

      for (const row of achievements) {
        const badgeKey = String(row.badge_key ?? "");
        const exists = await runSqlOne<{ seen: number }>(
          "SELECT 1 AS seen FROM achievements WHERE student_id = ? AND badge_key = ?",
          [newStudentId, badgeKey],
        );
        if (exists) continue;
        await runSqlExec(
          `INSERT INTO achievements
             (id, student_id, badge_key, tier, title, description, xp_awarded, stars_awarded, unlocked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId(),
            newStudentId,
            badgeKey,
            String(row.tier ?? ""),
            String(row.title ?? ""),
            String(row.description ?? ""),
            Number(row.xp_awarded ?? 0),
            Number(row.stars_awarded ?? 0),
            String(row.unlocked_at ?? new Date().toISOString()),
          ],
        );
      }

      for (const row of inventory) {
        const itemKey = String(row.item_key ?? "");
        if (!findShopItem(itemKey)) continue;
        const exists = await runSqlOne<{ seen: number }>(
          "SELECT 1 AS seen FROM inventory WHERE student_id = ? AND item_key = ?",
          [newStudentId, itemKey],
        );
        if (exists) continue;
        await runSqlExec(
          `INSERT INTO inventory (id, student_id, item_key, acquired_at)
           VALUES (?, ?, ?, ?)`,
          [newId(), newStudentId, itemKey, String(row.acquired_at ?? new Date().toISOString())],
        );
      }

      // Equipped: clear slots pointing at unowned items.
      const ownedRows = (await runSql<{ item_key: string }>(
        "SELECT item_key FROM inventory WHERE student_id = ?",
        [newStudentId],
      )) as { item_key: string }[];
      const owned = new Set(ownedRows.map((r) => r.item_key));
      const avatarKey = equipped.avatar && owned.has(String(equipped.avatar)) ? String(equipped.avatar) : null;
      const titleKey = equipped.title && owned.has(String(equipped.title)) ? String(equipped.title) : null;
      const frameKey = equipped.frame && owned.has(String(equipped.frame)) ? String(equipped.frame) : null;
      const bannerKey = equipped.banner && owned.has(String(equipped.banner)) ? String(equipped.banner) : null;
      const skinKey = equipped.skin && owned.has(String(equipped.skin)) ? String(equipped.skin) : null;
      if (avatarKey || titleKey || frameKey || bannerKey || skinKey) {
        await runSqlExec(
          `INSERT INTO equipped (student_id, avatar_key, title_key, frame_key, banner_key, companion_skin, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            newStudentId,
            avatarKey,
            titleKey,
            frameKey,
            bannerKey,
            skinKey,
            new Date().toISOString(),
          ],
        );
      }

      for (const row of bosses) {
        const oldSheetId = String(row.sheet_id ?? "");
        const newSheetId = sheetIdMap.get(oldSheetId) ?? oldSheetId;
        await runSqlExec(
          `INSERT INTO bosses
             (id, sheet_id, student_id, name, max_hp, defeated_at, created_at, revival_count, revivals_paid_this_season, last_revived_at, last_revival_season, state)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId(),
            newSheetId,
            newStudentId,
            String(row.name ?? "Boss"),
            Number(row.max_hp ?? 100),
            row.defeated_at ? String(row.defeated_at) : null,
            String(row.created_at ?? new Date().toISOString()),
            Number(row.revival_count ?? 0),
            Number(row.revivals_paid_this_season ?? 0),
            row.last_revived_at ? String(row.last_revived_at) : null,
            row.last_revival_season ? String(row.last_revival_season) : null,
            String(row.state ?? "active"),
          ],
        );
      }

      for (const row of dailyClaims) {
        await runSqlExec(
          `INSERT INTO daily_claims (id, student_id, claim_date, cycle_day, stars, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            newId(),
            newStudentId,
            String(row.claim_date ?? new Date().toISOString().slice(0, 10)),
            Number(row.cycle_day ?? 1),
            Number(row.stars ?? 0),
            String(row.created_at ?? new Date().toISOString()),
          ],
        );
      }

      // Quest claims: keep only latest current row per slot, drop superseded.
      const questBySlot = new Map<string, Record<string, unknown>>();
      for (const row of questClaims) {
        const kind = String(row.kind ?? "daily");
        const periodStart = String(row.period_start ?? "");
        const difficulty = String(row.difficulty ?? "easy");
        const questKey = row.quest_key ? String(row.quest_key) : null;
        if (!questKey) continue; // drop superseded
        const slot = `${kind}:${periodStart}:${difficulty}`;
        const existing = questBySlot.get(slot);
        if (!existing) {
          questBySlot.set(slot, row);
          continue;
        }
        // Prefer completed, then higher id.
        const existingCompleted = Number(existing.completed ?? 0);
        const rowCompleted = Number(row.completed ?? 0);
        if (rowCompleted > existingCompleted || (rowCompleted === existingCompleted && String(row.id ?? "") > String(existing.id ?? ""))) {
          questBySlot.set(slot, row);
        }
      }

      const tableForKind = (kind: string) =>
        kind === "weekly" ? "weekly_quests" : kind === "monthly" ? "monthly_quests" : kind === "quarterly" ? "quarterly_quests" : "daily_quests";

      for (const row of questBySlot.values()) {
        const kind = String(row.kind ?? "daily");
        const table = tableForKind(kind);
        await runSqlExec(
          `INSERT INTO ${table}
             (id, student_id, difficulty, description, target, reward_xp, reward_stars, completed, completed_at, period_start, period_end, quest_key)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId(),
            newStudentId,
            String(row.difficulty ?? "easy"),
            String(row.description ?? ""),
            Number(row.target ?? 1),
            Number(row.reward_xp ?? 0),
            Number(row.reward_stars ?? 0),
            Number(row.completed ?? 0),
            row.completed_at ? String(row.completed_at) : null,
            String(row.period_start ?? new Date().toISOString().slice(0, 10)),
            String(row.period_end ?? new Date().toISOString().slice(0, 10)),
            String(row.quest_key),
          ],
        );
      }

      // Companions: exactly one.
      const companion = companions[0];
      if (companion) {
        await runSqlExec(
          `INSERT INTO companions (student_id, name, skin, created_at)
           VALUES (?, ?, ?, ?)`,
          [
            newStudentId,
            String(companion.name ?? "Companion"),
            String(companion.skin ?? "ember"),
            String(companion.created_at ?? new Date().toISOString()),
          ],
        );
      }

      // Seasons: season_progress rows.
      for (const row of seasons) {
        const seasonId = String(row.season_id ?? "");
        const seasonExists = await runSqlOne<{ seen: number }>("SELECT 1 AS seen FROM seasons WHERE id = ?", [seasonId]);
        if (!seasonExists) continue;
        const exists = await runSqlOne<{ seen: number }>(
          "SELECT 1 AS seen FROM season_progress WHERE student_id = ? AND season_id = ?",
          [newStudentId, seasonId],
        );
        if (exists) continue;
        await runSqlExec(
          `INSERT INTO season_progress (student_id, season_id, season_xp)
           VALUES (?, ?, ?)`,
          [newStudentId, seasonId, Number(row.season_xp ?? 0)],
        );
      }

      for (const row of prestige) {
        await runSqlExec(
          `INSERT INTO prestige_events (id, student_id, xp_before, stars_spent, created_at, undone_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            newId(),
            newStudentId,
            Number(row.xp_before ?? 0),
            Number(row.stars_spent ?? 0),
            String(row.created_at ?? new Date().toISOString()),
            row.undone_at ? String(row.undone_at) : null,
          ],
        );
      }

      // Groups: reuse by name or create.
      const groupIdMap = new Map<string, string>();
      for (const row of groups) {
        const name = String(row.name ?? "Group");
        const existing = (await runSqlOne<{ id: string; invite_code: string }>(
          "SELECT id, invite_code FROM groups WHERE lower(name) = lower(?)",
          [name],
        )) as { id: string; invite_code: string } | undefined;
        let groupId: string;
        if (existing) {
          groupId = existing.id;
        } else {
          groupId = newId();
          const inviteCode = Math.random().toString(36).slice(2, 8).toUpperCase();
          await runSqlExec(
            `INSERT INTO groups (id, name, invite_code, owner_id, created_at)
             VALUES (?, ?, ?, ?, ?)`,
            [groupId, name, inviteCode, newStudentId, new Date().toISOString()],
          );
        }
        groupIdMap.set(name.toLowerCase(), groupId);

        const member = await runSqlOne<{ seen: number }>(
          "SELECT 1 AS seen FROM group_members WHERE group_id = ? AND student_id = ?",
          [groupId, newStudentId],
        );
        if (!member) {
          await runSqlExec(
            "INSERT INTO group_members (group_id, student_id, joined_at) VALUES (?, ?, ?)",
            [groupId, newStudentId, new Date().toISOString()],
          );
        }

        const messages = Array.isArray(row.my_messages) ? (row.my_messages as Record<string, unknown>[]) : [];
        for (const msg of messages) {
          await runSqlExec(
            `INSERT INTO group_messages (id, group_id, student_id, body, created_at)
             VALUES (?, ?, ?, ?, ?)`,
            [
              newId(),
              groupId,
              newStudentId,
              String(msg.body ?? msg.text ?? ""),
              String(msg.created_at ?? msg.timestamp ?? new Date().toISOString()),
            ],
          );
        }
      }

      for (const row of duels) {
        const groupName = String(row.group_name ?? "");
        const newGroupId = groupIdMap.get(groupName.toLowerCase());
        if (!newGroupId) continue;
        await runSqlExec(
          `INSERT INTO duels
             (id, group_id, challenger_id, opponent_id, opponent_name, status, start_date, end_date, created_at, settled_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId(),
            newGroupId || null,
            newStudentId,
            null,
            row.opponent_name ? String(row.opponent_name) : null,
            String(row.status ?? "completed"),
            row.start_date ? String(row.start_date) : null,
            row.end_date ? String(row.end_date) : null,
            String(row.created_at ?? new Date().toISOString()),
            row.settled_at ? String(row.settled_at) : null,
          ],
        );
      }

      return newStudentId;
    })();

    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE, await createSessionCookieValue(result), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE,
      secure: process.env.NODE_ENV === "production",
    });

    return NextResponse.json({ ok: true, redirect: "/", toast: "Desk restored." });
  } catch {
    return NextResponse.json(
      { error: "Nothing was imported. Your current desk is unchanged." },
      { status: 400 },
    );
  }
}