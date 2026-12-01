import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSheetAction } from "@/app/actions/sheets";
import { SheetCard, type TopicSummary } from "@/components/sheets/sheet-card";
import { db } from "@/lib/db";
import { getStudent, readSessionCookie } from "@/lib/session";

interface SheetRow {
  id: string;
  subject: string;
  title: string;
  exam_date: string | null;
}

interface TopicRow extends TopicSummary {
  sheet_id: string;
}

export default async function SheetsPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const sheets = db
    .prepare(
      "SELECT id, subject, title, exam_date FROM sheets WHERE student_id = ? ORDER BY created_at DESC",
    )
    .all(student.id) as SheetRow[];

  const topics = db
    .prepare(
      `SELECT t.id, t.sheet_id, t.title, t.status
         FROM topics t
         JOIN sheets s ON s.id = t.sheet_id
        WHERE s.student_id = ?
        ORDER BY t.updated_at DESC`,
    )
    .all(student.id) as TopicRow[];

  const topicsBySheet = new Map<string, TopicRow[]>();
  for (const topic of topics) {
    const bucket = topicsBySheet.get(topic.sheet_id) ?? [];
    bucket.push(topic);
    topicsBySheet.set(topic.sheet_id, bucket);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.35em] text-ember-400">Sheets</p>
          <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">
            Every subject, one board.
          </h1>
          <p className="mt-2 text-sm text-white/50">
            Move a topic through revision here or on the dashboard — it is the same data.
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
      </header>

      {sheets.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/15 p-10 text-center">
          <p className="text-sm text-white/60">
            No sheets yet. Create your first subject sheet to start tracking topics.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {sheets.map((sheet) => (
            <SheetCard
              key={sheet.id}
              sheet={sheet}
              topics={topicsBySheet.get(sheet.id) ?? []}
            />
          ))}
        </div>
      )}
    </div>
  );
}
