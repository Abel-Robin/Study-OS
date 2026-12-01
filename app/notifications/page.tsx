import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getStudent, readSessionCookie } from "@/lib/session";

export default async function NotificationsPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs uppercase tracking-[0.35em] text-ember-400">Notifications</p>
        <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">Quiet by design.</h1>
        <p className="mt-2 max-w-xl text-sm text-white/50">
          Study OS never sends push, email or SMS. Everything worth knowing waits for you on a
          page you choose to open.
        </p>
      </header>

      <div className="rounded-3xl border border-dashed border-white/15 p-10 text-center">
        <p className="text-sm text-white/60">Nothing here, and that is the point.</p>
      </div>
    </div>
  );
}
