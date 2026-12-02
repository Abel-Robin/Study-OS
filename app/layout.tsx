import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { AppNav } from "@/components/nav/app-nav";
import { hasArenaNudge } from "@/lib/arena";
import { getStudent, readSessionCookie } from "@/lib/session";

export const metadata: Metadata = {
  title: "Study OS",
  description: "A quiet exam-prep desk with sheets, focus sessions and quests.",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));
  const hideGame = student?.hide_game === 1;
  const hasNudge = student && !hideGame ? await hasArenaNudge(student.id) : false;

  return (
    <html lang="en">
      <body className="min-h-screen">
        <div className="mx-auto flex min-h-screen w-full max-w-6xl">
          <AppNav hideGame={hideGame} hasNudge={hasNudge} />
          <div className="flex min-h-screen min-w-0 flex-1 flex-col px-4 pb-28 sm:px-6 md:pb-10">
            <main className="flex-1 py-6 md:py-8">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
