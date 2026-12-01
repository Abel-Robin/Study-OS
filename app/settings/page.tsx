import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { setHideGameAction } from "@/app/actions/settings";
import { getStudent, readSessionCookie } from "@/lib/session";

export default async function SettingsPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs uppercase tracking-[0.35em] text-ember-400">Settings</p>
        <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">
          Make the app yours.
        </h1>
      </header>

      <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
        <form action={setHideGameAction} className="space-y-4">
          <label htmlFor="hideGame" className="flex items-start gap-3">
            <input
              id="hideGame"
              name="hideGame"
              type="checkbox"
              defaultChecked={student.hide_game === 1}
              className="mt-0.5 size-4 rounded border-white/20 bg-ink-900 accent-ember-400"
            />
            <span>
              <span className="block text-sm font-semibold text-white">
                Hide game elements
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-white/50">
                Removes the Arena tab, its sub-tabs and every level, XP and star surface. Sheets,
                topics and focus sessions keep working exactly as before — nothing is lost, and
                switching this back off restores everything.
              </span>
            </span>
          </label>
          <button
            type="submit"
            className="rounded-xl bg-ember-400 px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-ember-300"
          >
            Save
          </button>
        </form>
      </section>
    </div>
  );
}
