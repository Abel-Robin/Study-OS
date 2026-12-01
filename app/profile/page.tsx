import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/session";
import { levelProgress } from "@/lib/award-service";
import { getStudent, readSessionCookie } from "@/lib/session";

export default async function ProfilePage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const progress = levelProgress(student.xp);
  const hideGame = student.hide_game === 1;

  const rows: { label: string; value: string }[] = [
    { label: "Name", value: student.display_name },
    { label: "Class", value: student.class_level },
    ...(hideGame
      ? []
      : [
          { label: "Level", value: `${progress.level} · ${progress.rank}` },
          { label: "Total XP", value: `${student.xp}` },
          { label: "Current streak", value: `${student.streak} days` },
          { label: "Best streak", value: `${student.longest_streak} days` },
          { label: "Stars", value: `${student.stars_balance}` },
        ]),
    { label: "Member since", value: student.created_at.slice(0, 10) },
  ];

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs uppercase tracking-[0.35em] text-ember-400">Profile</p>
        <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">
          {student.display_name}
        </h1>
        <p className="mt-2 text-sm text-white/50">
          Your desk is linked to this browser&rsquo;s signed cookie only.
        </p>
      </header>

      <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
        <dl className="grid gap-3 sm:grid-cols-2">
          {rows.map((row) => (
            <div key={row.label} className="rounded-2xl border border-white/10 bg-ink-900/60 px-4 py-3">
              <dt className="text-[0.65rem] uppercase tracking-[0.22em] text-white/40">
                {row.label}
              </dt>
              <dd className="mt-1 text-sm text-white/85">{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="flex flex-wrap gap-2">
        <Link
          href="/settings"
          className="rounded-xl border border-white/15 px-4 py-2 text-sm text-white/75 transition hover:bg-white/10 hover:text-white"
        >
          Settings
        </Link>
        <form action={signOutAction}>
          <button
            type="submit"
            className="rounded-xl border border-white/15 px-4 py-2 text-sm text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            Sign out
          </button>
        </form>
      </section>
    </div>
  );
}
