import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { BossCard } from "@/components/arena/boss-card";
import { MasteryMap, type MasteryTopic } from "@/components/arena/mastery-map";
import { getBossBoard, type BossBoardItem } from "@/lib/bosses";
import { runSql } from "@/lib/db";
import { cachedRead } from "@/lib/read-cache";
import { formatDateLabel } from "@/lib/quests";
import { getStudent, readSessionCookie } from "@/lib/session";

interface SheetRow {
  id: string;
  subject: string;
  title: string;
  exam_date: string | null;
}

interface TopicRow extends MasteryTopic {
  sheet_id: string;
}

interface ProgressPayload {
  bosses: BossBoardItem[];
  sheets: SheetRow[];
  topics: TopicRow[];
}

/** All three reads still run in parallel; the result is reused across visits. */
async function readProgress(studentId: string): Promise<ProgressPayload> {
  const [bosses, sheets, topics] = await Promise.all([
    getBossBoard(studentId),
    runSql<SheetRow>(
      "SELECT id, subject, title, exam_date FROM sheets WHERE student_id = ? ORDER BY created_at DESC",
      [studentId],
    ) as Promise<SheetRow[]>,
    runSql<TopicRow>(
      `SELECT t.id, t.sheet_id, t.title, t.status
         FROM topics t
         JOIN sheets s ON s.id = t.sheet_id
        WHERE s.student_id = ?
        ORDER BY t.id ASC`,
      [studentId],
    ) as Promise<TopicRow[]>,
  ]);
  return { bosses, sheets, topics };
}

const loadProgress = (studentId: string) =>
  cachedRead(`arena-progress:${studentId}`, 30_000, () => readProgress(studentId));

export default async function ArenaProgressPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const { bosses, sheets, topics } = await loadProgress(student.id);

  const topicsBySheet = new Map<string, MasteryTopic[]>();
  for (const topic of topics) {
    const bucket = topicsBySheet.get(topic.sheet_id) ?? [];
    bucket.push({ id: topic.id, title: topic.title, status: topic.status });
    topicsBySheet.set(topic.sheet_id, bucket);
  }

  const standing = bosses.filter((boss) => boss.state !== "defeated");
  const defeated = bosses.filter((boss) => boss.state === "defeated");

  return (
    <div className="space-y-6">
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-white">Bosses</h2>
            <p className="mt-1 text-sm text-white/50">
              One boss per sheet. Its HP is the topics you have left — every topic you finish takes
              100 off.
            </p>
          </div>
          <p className="text-xs text-white/35">
            {defeated.length} defeated · {standing.length} still standing
          </p>
        </div>

        {bosses.length === 0 ? (
          <div className="mt-4 rounded-3xl border border-dashed border-white/15 p-8 text-center">
            <p className="text-sm text-white/55">
              No bosses yet. Add a topic to a sheet and one wakes up.
            </p>
            <Link
              href="/sheets"
              className="mt-3 inline-block text-sm text-ember-300 transition hover:text-ember-200"
            >
              Go to sheets
            </Link>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {bosses.map((boss) => (
              <BossCard key={boss.bossId} boss={boss} />
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-white">Mastery map</h2>
            <p className="mt-1 text-sm text-white/50">
              One path per sheet. Open a node to change its status — same data as the sheet card.
            </p>
          </div>
        </div>

        {sheets.length === 0 ? (
          <div className="mt-4 rounded-3xl border border-dashed border-white/15 p-8 text-center">
            <p className="text-sm text-white/55">Your first sheet becomes your first path.</p>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            {sheets.map((sheet) => (
              <MasteryMap
                key={sheet.id}
                sheet={{
                  id: sheet.id,
                  subject: sheet.subject,
                  title: sheet.title,
                  examDate: sheet.exam_date,
                }}
                topics={topicsBySheet.get(sheet.id) ?? []}
              />
            ))}
          </div>
        )}

        <p className="mt-3 text-xs text-white/30">
          Exam dates:{" "}
          {sheets.filter((sheet) => sheet.exam_date).length > 0
            ? sheets
                .filter((sheet) => sheet.exam_date)
                .map((sheet) => `${sheet.title} — ${formatDateLabel(sheet.exam_date)}`)
                .join(" · ")
            : "none set yet."}
        </p>
      </section>
    </div>
  );
}
