import Link from "next/link";
import { headers } from "next/headers";
import { createSheetAction } from "@/app/actions/sheets";
import { signInAction, signOutAction } from "@/app/actions/session";
import { LandingRestore } from "@/components/landing/restore";
import { SheetCard, type TopicSummary } from "@/components/sheets/sheet-card";
import { DAILY_XP_CAP, levelProgress, streakMultiplier, xpEarnedToday } from "@/lib/award-service";
import { runSql, runSqlOne } from "@/lib/db";
import { getStudent, readSessionCookie } from "@/lib/session";

interface SheetRow {
  id: string;
  subject: string;
  title: string;
  exam_date: string | null;
  created_at: string;
}

interface TopicRow extends TopicSummary {
  sheet_id: string;
}

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-4">
      <p className="text-[0.65rem] uppercase tracking-[0.22em] text-white/40">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-white">{value}</p>
      {hint && <p className="mt-1 text-xs text-white/45">{hint}</p>}
    </div>
  );
}

function Welcome() {
  return (
    <div className="mx-auto max-w-2xl pt-6">
      <p className="text-xs uppercase tracking-[0.4em] text-ember-400">Exam season</p>
      <h1 className="mt-4 font-display text-4xl leading-tight text-white sm:text-5xl">
        Your study desk, gamified.
      </h1>
      <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/60">
        Track each subject as a sheet, move topics through revision, run focus sessions and
        collect XP, stars and streak rewards across daily, weekly, monthly and quarterly
        quests.
      </p>

      <form
        action={signInAction}
        className="mt-8 grid gap-4 rounded-3xl border border-white/10 bg-white/[0.04] p-6"
      >
        <div>
          <label
            htmlFor="displayName"
            className="text-xs uppercase tracking-[0.2em] text-white/50"
          >
            Your name
          </label>
          <input
            id="displayName"
            name="displayName"
            required
            autoComplete="off"
            placeholder="Aarav Menon"
            className="mt-2 w-full rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2.5 text-sm text-white outline-none transition focus:border-ember-400/60"
          />
        </div>
        <div>
          <label
            htmlFor="classLevel"
            className="text-xs uppercase tracking-[0.2em] text-white/50"
          >
            Class level
          </label>
          <select
            id="classLevel"
            name="classLevel"
            defaultValue="Class 12"
            className="mt-2 w-full rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2.5 text-sm text-white outline-none transition focus:border-ember-400/60"
          >
            <option>Class 9</option>
            <option>Class 10</option>
            <option>Class 11</option>
            <option>Class 12</option>
            <option>Foundation</option>
          </select>
        </div>
        <button
          type="submit"
          className="rounded-xl bg-ember-400 px-4 py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-ember-300"
        >
          Open my study desk
        </button>
        <p className="text-xs text-white/35">
          No password, no email. Your desk is linked to a signed cookie on this browser.
        </p>
      </form>
      <LandingRestore />
    </div>
  );
}

export default async function DashboardPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    return <Welcome />;
  }

  const hideGame = student.hide_game === 1;
  const progress = levelProgress(student.xp);
  const multiplier = streakMultiplier(student.streak);

  const [sheets, topics, recentAttempts, dueFlashcards, todayXp] = await Promise.all([
    runSql<SheetRow>(
      "SELECT id, subject, title, exam_date, created_at FROM sheets WHERE student_id = ? ORDER BY created_at DESC",
      [student.id],
    ),
    runSql<TopicRow & { updated_at: string }>(
      `SELECT t.id, t.sheet_id, t.title, t.status, t.updated_at
         FROM topics t
         JOIN sheets s ON s.id = t.sheet_id
        WHERE s.student_id = ?
        ORDER BY t.updated_at DESC`,
      [student.id],
    ),
    runSql<{ label: string; score: number; out_of: number; taken_at: string; sheet_title: string; subject: string }>(
      `SELECT a.label, a.score, a.out_of, a.taken_at, s.title AS sheet_title, s.subject
         FROM attempts a
         JOIN sheets s ON s.id = a.sheet_id
        WHERE s.student_id = ?
        ORDER BY a.created_at DESC
        LIMIT 3`,
      [student.id],
    ),
    runSqlOne<{ total: number }>(
      "SELECT COUNT(*) AS total FROM flashcards WHERE student_id = ? AND due_at <= ?",
      [student.id, new Date().toISOString()],
    ),
    xpEarnedToday(student.id),
  ]);

  const topicsBySheet = new Map<string, TopicRow[]>();
  for (const topic of topics) {
    const bucket = topicsBySheet.get(topic.sheet_id) ?? [];
    bucket.push(topic);
    topicsBySheet.set(topic.sheet_id, bucket);
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.35em] text-ember-400">
            {student.class_level}
          </p>
          <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">
            {student.display_name}&rsquo;s desk
          </h1>
          {!hideGame && (
            <p className="mt-2 text-sm text-white/50">
              Level {progress.level} · {progress.rank}
              {progress.xpToNextLevel > 0
                ? ` · ${progress.xpToNextLevel} XP to level ${progress.level + 1}`
                : " · max level"}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/focus"
            className="rounded-xl bg-ember-400 px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-ember-300"
          >
            Enter focus room
          </Link>
          <form action={signOutAction}>
            <button
              type="submit"
              className="rounded-xl border border-white/15 px-3 py-2 text-sm text-white/60 transition hover:bg-white/10 hover:text-white"
            >
              Sign out
            </button>
          </form>
        </div>
      </header>

      {!hideGame && (
        <>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Level"
          value={`${progress.level} · ${progress.rank}`}
          hint={`${student.xp} XP total`}
        />
        <StatCard
          label="Streak"
          value={`${student.streak} days`}
          hint={`Best ${student.longest_streak} · ×${multiplier.toFixed(1)} XP`}
        />
        <StatCard
          label="Stars"
          value={`${student.stars_balance}`}
          hint="1 star per 10 XP earned"
        />
        <StatCard
          label="XP today"
          value={`${todayXp}/${DAILY_XP_CAP}`}
          hint={todayXp >= DAILY_XP_CAP ? "Daily cap reached" : "Resets at midnight"}
        />
      </section>

      <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[0.65rem] uppercase tracking-[0.22em] text-white/40">
              Level progress
            </p>
            <p className="mt-1 text-sm text-white/60">
              {progress.xpIntoLevel} / {progress.nextLevelXp - progress.levelStartXp} XP into
              level {progress.level}
            </p>
          </div>
          <p className="text-xs text-white/40">{student.xp} XP</p>
        </div>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-ember-500 via-ember-400 to-ember-300"
            style={{ width: `${Math.round(progress.progress * 100)}%` }}
          />
        </div>
      </section>
        </>
      )}

      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl text-white">Subject sheets</h2>
            <p className="mt-1 text-sm text-white/50">
              Each sheet holds the topics for one subject and exam.
            </p>
          </div>
          <details className="rounded-2xl border border-white/10 bg-white/[0.035]">
            <summary className="cursor-pointer list-none px-4 py-2 text-sm font-semibold text-ember-300">
              + New sheet
            </summary>
            <form action={createSheetAction} className="grid gap-3 border-t border-white/10 p-4">
              <input
                name="subject"
                required
                placeholder="Subject (e.g. Physics)"
                className="rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
              />
              <input
                name="title"
                required
                placeholder="Sheet title (e.g. Electromagnetism)"
                className="rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
              />
              <label className="text-xs text-white/40">
                Exam date
                <input
                  type="date"
                  name="examDate"
                  className="mt-1 w-full rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
                />
              </label>
              <button
                type="submit"
                className="rounded-xl bg-ember-400 px-3 py-2 text-sm font-semibold text-ink-950 transition hover:bg-ember-300"
              >
                Create sheet
              </button>
            </form>
          </details>
        </div>

        {sheets.length === 0 ? (
          <div className="mt-4 rounded-3xl border border-dashed border-white/15 p-10 text-center">
            <p className="text-sm text-white/60">
              No sheets yet. Create your first subject sheet to start tracking topics.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {sheets.map((sheet) => (
              <SheetCard
                key={sheet.id}
                sheet={sheet}
                topics={topicsBySheet.get(sheet.id) ?? []}
              />
            ))}
          </div>
        )}
      </section>

      {recentAttempts.length > 0 && (
        <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
          <h2 className="font-display text-xl text-white">Recent attempts</h2>
          <ul className="mt-3 space-y-2">
            {recentAttempts.map((a, i) => (
              <li key={i} className="text-sm text-white/70">
                <Link href="/sheets" className="hover:text-white">
                  {a.sheet_title} · {a.label} · {Math.round((a.score / a.out_of) * 100)}% ·{" "}
                  {new Date(`${a.taken_at}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(dueFlashcards?.total ?? 0) > 0 && (
        <p className="text-sm text-white/60">
          <Link href="/sheets" className="text-ember-300 hover:text-ember-200">
            {dueFlashcards?.total ?? 0} flashcards due today
          </Link>
        </p>
      )}
    </div>
  );
}
