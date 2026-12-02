import { NextResponse } from "next/server";
import { runSql, runSqlOne, runSqlExec } from "@/lib/db";
import { getStudent, readSessionCookie } from "@/lib/session";

export async function GET(request: Request) {
  const cookieHeader = request.headers.get("cookie");
  const student = await getStudent(await readSessionCookie(cookieHeader));
  if (!student) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const sid = student.id;

  const sheets = await runSql("SELECT * FROM sheets WHERE student_id = ?", [sid]);
  const sheetIds = (sheets as { id: string }[]).map((s) => s.id);

  const topics =
    sheetIds.length === 0
      ? []
      : await runSql(`SELECT t.* FROM topics t JOIN sheets s ON s.id = t.sheet_id WHERE s.student_id = ?`, [sid]);

  const focusSessions = await runSql("SELECT * FROM focus_sessions WHERE student_id = ?", [sid]);
  const attempts =
    sheetIds.length === 0
      ? []
      : await runSql(`SELECT a.* FROM attempts a JOIN sheets s ON s.id = a.sheet_id WHERE s.student_id = ?`, [sid]);
  const flashcards =
    sheetIds.length === 0
      ? []
      : await runSql(`SELECT f.* FROM flashcards f JOIN sheets s ON s.id = f.sheet_id WHERE s.student_id = ?`, [sid]);
  const flashcardReviews = await runSql("SELECT * FROM flashcard_reviews WHERE student_id = ?", [sid]);
  const xpEvents = await runSql("SELECT * FROM xp_events WHERE student_id = ?", [sid]);
  const starEvents = await runSql("SELECT * FROM star_events WHERE student_id = ?", [sid]);
  const achievements = await runSql("SELECT * FROM achievements WHERE student_id = ?", [sid]);
  const inventory = await runSql("SELECT * FROM inventory WHERE student_id = ?", [sid]);
  const equippedRow = (await runSqlOne(
    "SELECT avatar_key, title_key, frame_key, banner_key, companion_skin FROM equipped WHERE student_id = ?",
    [sid],
  )) as
    | {
        avatar_key: string | null;
        title_key: string | null;
        frame_key: string | null;
        banner_key: string | null;
        companion_skin: string | null;
      }
    | undefined;
  const equipped: Record<string, string> = {};
  if (equippedRow?.avatar_key) equipped.avatar = equippedRow.avatar_key;
  if (equippedRow?.title_key) equipped.title = equippedRow.title_key;
  if (equippedRow?.frame_key) equipped.frame = equippedRow.frame_key;
  if (equippedRow?.banner_key) equipped.banner = equippedRow.banner_key;
  if (equippedRow?.companion_skin) equipped.skin = equippedRow.companion_skin;

  const bosses =
    sheetIds.length === 0
      ? []
      : await runSql(`SELECT b.* FROM bosses b JOIN sheets s ON s.id = b.sheet_id WHERE s.student_id = ?`, [sid]);

  const dailyClaims = await runSql("SELECT * FROM daily_claims WHERE student_id = ?", [sid]);

  const questClaims = [
    ...(await runSql("SELECT 'daily' AS kind, * FROM daily_quests WHERE student_id = ?", [sid])),
    ...(await runSql("SELECT 'weekly' AS kind, * FROM weekly_quests WHERE student_id = ?", [sid])),
    ...(await runSql("SELECT 'monthly' AS kind, * FROM monthly_quests WHERE student_id = ?", [sid])),
    ...(await runSql("SELECT 'quarterly' AS kind, * FROM quarterly_quests WHERE student_id = ?", [sid])),
  ];

  const companions = await runSql("SELECT * FROM companions WHERE student_id = ?", [sid]);
  const seasons = await runSql("SELECT * FROM season_progress WHERE student_id = ?", [sid]);
  const prestige = await runSql("SELECT * FROM prestige_events WHERE student_id = ?", [sid]);

  // Duels: only this student's side plus opponent display name snapshot.
  const duelRows = (await runSql(
    `SELECT d.*, g.name AS group_name,
            CASE WHEN d.challenger_id = ? THEN opp.display_name ELSE ch.display_name END AS opponent_name
       FROM duels d
       LEFT JOIN groups g ON g.id = d.group_id
       LEFT JOIN students ch ON ch.id = d.challenger_id
       LEFT JOIN students opp ON opp.id = d.opponent_id
      WHERE d.challenger_id = ? OR d.opponent_id = ?`,
    [sid, sid, sid],
  )) as Record<string, unknown>[];
  const duels = duelRows.map((row) => {
    const studentWasChallenger = row.challenger_id === sid;
    return {
      ...row,
      student_was_challenger: studentWasChallenger,
      opponent_name: row.opponent_name ?? null,
    };
  });

  // Groups: only this student's own messages.
  const groupRows = (await runSql(
    `SELECT g.id, g.name, g.invite_code, gm.student_id
       FROM groups g
       JOIN group_members gm ON gm.group_id = g.id
      WHERE gm.student_id = ?`,
    [sid],
  )) as { id: string; name: string; invite_code: string; student_id: string }[];
  const groups = await Promise.all(groupRows.map(async (group) => {
    const roleRow = (await runSqlOne(
      "SELECT 1 AS owner FROM groups WHERE id = ? AND owner_id = ?",
      [group.id, sid],
    )) as { owner: number } | undefined;
    const messages = await runSql(
      "SELECT id, body, created_at FROM group_messages WHERE group_id = ? AND student_id = ? ORDER BY created_at ASC",
      [group.id, sid],
    );
    return {
      name: group.name,
      role: roleRow ? "owner" : "member",
      invite_code: group.invite_code,
      my_messages: messages,
    };
  }));

  const exportedAt = new Date().toISOString();
  const payload = {
    format: "study-os-export",
    schema_version: 1,
    exported_at: exportedAt,
    student: {
      display_name: student.display_name,
      class_level: student.class_level,
      xp: student.xp,
      stars_balance: student.stars_balance,
      streak: student.streak,
      longest_streak: student.longest_streak,
      combo_days: student.combo_days,
      combo_last_date: student.combo_last_date,
      quiet_mode: student.quiet_mode,
      show_on_leaderboard: student.show_on_leaderboard,
      prestige_count: student.prestige_count,
      created_at: student.created_at,
      hide_game: student.hide_game,
      last_exported_at: null,
    },
    sheets,
    topics,
    focus_sessions: focusSessions,
    attempts,
    flashcards,
    flashcard_reviews: flashcardReviews,
    xp_events: xpEvents,
    star_events: starEvents,
    achievements,
    inventory,
    equipped,
    bosses,
    daily_claims: dailyClaims,
    quest_claims: questClaims,
    companions,
    seasons,
    prestige,
    duels,
    groups,
  };

  await runSqlExec("UPDATE students SET last_exported_at = ? WHERE id = ?", [exportedAt, sid]);

  const date = exportedAt.slice(0, 10);
  const filename = `study-os-export-${date}.json`;
  const body = JSON.stringify(payload, null, 2);

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}