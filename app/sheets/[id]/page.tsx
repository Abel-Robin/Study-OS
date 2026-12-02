import { headers } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { deleteSheetAction } from "@/app/actions/sheets";
import { runSql, runSqlOne } from "@/lib/db";
import { getStudent, readSessionCookie } from "@/lib/session";
import { SheetInner } from "@/components/sheets/sheet-inner";

export default async function SheetPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const sheet = (await runSqlOne<{
    id: string;
    subject: string;
    title: string;
    exam_date: string | null;
  }>("SELECT id, subject, title, exam_date FROM sheets WHERE id = ? AND student_id = ?", [id, student.id])) as
    | { id: string; subject: string; title: string; exam_date: string | null }
    | undefined;

  if (!sheet) {
    notFound();
  }

  const [topics, cards, attempts] = await Promise.all([
    runSql<{ id: string; title: string }>(
      "SELECT id, title FROM topics WHERE sheet_id = ? ORDER BY updated_at ASC",
      [sheet.id],
    ),
    runSql<{
      id: string;
      front: string;
      back: string;
      box: number;
      due_at: string;
      topic_id: string | null;
    }>(
      "SELECT id, front, back, box, due_at, topic_id FROM flashcards WHERE sheet_id = ? AND student_id = ?",
      [sheet.id, student.id],
    ),
    runSql<{
      id: string;
      label: string;
      score: number;
      out_of: number;
      taken_at: string;
      note: string | null;
    }>(
      "SELECT id, label, score, out_of, taken_at, note FROM attempts WHERE sheet_id = ? AND student_id = ? ORDER BY taken_at DESC",
      [sheet.id, student.id],
    ),
  ]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.35em] text-ember-400">Sheets</p>
          <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">
            {sheet.subject} · {sheet.title}
          </h1>
          <p className="mt-2 text-sm text-white/50">Open a sheet to add chapters, flashcards and past papers.</p>
        </div>
        <form action={deleteSheetAction}>
          <input type="hidden" name="sheetId" value={sheet.id} />
          <button
            type="submit"
            className="rounded-xl border border-rose-400/30 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-400/10"
          >
            Delete sheet
          </button>
        </form>
      </header>

      <SheetInner
        sheetId={sheet.id}
        topics={topics}
        cards={cards}
        attempts={attempts}
      />
    </div>
  );
}
