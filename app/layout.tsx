import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { AppNav } from "@/components/nav/app-nav";
import { APPEARANCE_DEFAULTS, readAppearance, tabTitle } from "@/lib/appearance";
import { CLAIMABLE_QUEST_COUNT_SQL } from "@/lib/arena";
import { runSqlOne } from "@/lib/db";
import { cachedRead } from "@/lib/read-cache";
import { startOfDay, toDateKey } from "@/lib/quests";
import { readSessionCookie, studentIdFromSessionCookieValue } from "@/lib/session";
import type { Student } from "@/lib/types";

const DESCRIPTION = "A quiet exam-prep desk with sheets, focus sessions and quests.";

const loadAppearance = (studentId: string) =>
  cachedRead(`appearance:${studentId}`, 30_000, () => readAppearance(studentId));

/** The tab title follows the student's own branding, defaulting to "Study OS". */
export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await headers();
  const studentId = studentIdFromSessionCookieValue(
    await readSessionCookie(cookieStore.get("cookie")),
  );
  const look = studentId ? await loadAppearance(studentId) : null;

  return { title: tabTitle(look), description: DESCRIPTION };
}

/**
 * The student row and the nudge share one round trip, and the result is
 * cached: navigation no longer waits for two sequential database calls just
 * to draw the sidebar. Writes that change either already revalidate "/".
 */
async function readShell(
  studentId: string,
): Promise<{ student: Student | null; hasNudge: boolean }> {
  const today = toDateKey(startOfDay(new Date()));
  const row = (await runSqlOne<{ student: Student | null; nudge: number }>(
    `SELECT to_jsonb(s) AS student,
            CASE WHEN
              NOT EXISTS (
                SELECT 1 FROM daily_claims c
                 WHERE c.student_id = s.id AND c.claim_date = ?
              )
              OR (${CLAIMABLE_QUEST_COUNT_SQL}) > 0
            THEN 1 ELSE 0 END AS nudge
       FROM students s
      WHERE s.id = ?`,
    [today, studentId, studentId, studentId, studentId],
  )) as { student: Student | null; nudge: number } | undefined;

  return { student: row?.student ?? null, hasNudge: (row?.nudge ?? 0) === 1 };
}

const loadShell = (studentId: string) =>
  cachedRead(`shell:${studentId}`, 30_000, () => readShell(studentId));

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const cookieStore = await headers();
  const studentId = studentIdFromSessionCookieValue(
    await readSessionCookie(cookieStore.get("cookie")),
  );

  const shell = studentId
    ? await loadShell(studentId)
    : { student: null as Student | null, hasNudge: false };

  const hideGame = shell.student?.hide_game === 1;
  const hasNudge = !hideGame && shell.hasNudge;
  const brand = shell.student
    ? {
        mark: shell.student.brand_mark || APPEARANCE_DEFAULTS.brandMark,
        name: shell.student.brand_name || APPEARANCE_DEFAULTS.brandName,
        tagline: shell.student.brand_tagline ?? null,
      }
    : undefined;

  return (
    <html lang="en">
      <body className="min-h-screen">
        <div className="mx-auto flex min-h-screen w-full max-w-6xl">
          <AppNav hideGame={hideGame} hasNudge={hasNudge} brand={brand} />
          <div className="flex min-h-screen min-w-0 flex-1 flex-col px-4 pb-28 sm:px-6 md:pb-10">
            <main className="flex-1 py-6 md:py-8">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
