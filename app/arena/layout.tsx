import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ArenaTabs } from "@/components/arena/arena-tabs";
import { ensureBadges } from "@/lib/badges";
import { getStudent, readSessionCookie } from "@/lib/session";

export default async function ArenaLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  // "Hide game elements" takes the whole Arena off the table, sub-tabs included.
  if (student.hide_game === 1) {
    redirect("/");
  }

  // Reconciliation on every Arena page load; each badge pays once.
  ensureBadges(student.id);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs uppercase tracking-[0.35em] text-ember-400">Arena</p>
        <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">The quiet game layer.</h1>
        <p className="mt-2 text-sm text-white/50">
          Everything here is built from work you already logged. Nothing needs extra effort.
        </p>
      </header>

      <ArenaTabs />

      <div>{children}</div>
    </div>
  );
}
