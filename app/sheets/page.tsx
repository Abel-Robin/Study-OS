import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSheetAction } from "@/app/actions/sheets";
import Link from "next/link";
import { runSql } from "@/lib/db";
import { cachedRead } from "@/lib/read-cache";
import { getStudent, readSessionCookie } from "@/lib/session";

interface SheetRow {
  id: string;
  subject: string;
  title: string;
  exam_date: string | null;
}

async function readSheets(studentId: string): Promise<SheetRow[]> {
  return (await runSql<SheetRow>(
    "SELECT id, subject, title, exam_date FROM sheets WHERE student_id = ? ORDER BY created_at DESC",
    [studentId],
  )) as SheetRow[];
}

const loadSheets = (studentId: string) =>
  cachedRead(`sheets:${studentId}`, 30_000, () => readSheets(studentId));

export default async function SheetsPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const sheets = await loadSheets(student.id);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.35em] text-ember-400">Sheets</p>
          <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">
            Every subject, one board.
          </h1>
          <p className="mt-2 text-sm text-white/50">
            Open a sheet to add chapters, flashcards and past papers.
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
            No sheets yet. Create your first subject sheet to start tracking chapters.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {sheets.map((sheet) => (
            <Link
              key={sheet.id}
              href={`/sheets/${sheet.id}`}
              className="flex h-full flex-col rounded-3xl border border-white/10 bg-white/[0.035] p-5 transition hover:border-white/25"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="rounded-full bg-ember-400/15 px-2.5 py-1 text-[0.65rem] font-semibold uppercase tracking-wider text-ember-300">
                    {sheet.subject}
                  </span>
                  <h3 className="mt-3 text-lg font-semibold text-white">{sheet.title}</h3>
                  <p className="mt-1 text-xs text-white/45">{sheet.exam_date ? new Date(sheet.exam_date + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : ""}</p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
