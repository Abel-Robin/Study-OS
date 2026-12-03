import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { saveAppearanceAction } from "@/app/actions/appearance";
import { setHideGameAction } from "@/app/actions/settings";
import { getStudent, readSessionCookie } from "@/lib/session";
import { DataCard } from "@/components/settings/data-card";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams?: Promise<{ restored?: string }>;
}) {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const params = (await searchParams) ?? {};
  const restored = params.restored === "1";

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

      <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
        <h2 className="font-display text-xl text-white">Your logo, banner and title</h2>
        <p className="mt-1 text-xs leading-relaxed text-white/45">
          The mark and name in the sidebar, the line under it and the browser tab title. The
          profile fields show on your Arena card and beat any shop item you have equipped. Leave a
          field empty to go back to the default.
        </p>

        <form action={saveAppearanceAction} className="mt-4 space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-white/50">
              Logo mark
              <input
                name="brandMark"
                maxLength={3}
                autoComplete="off"
                defaultValue={student.brand_mark ?? ""}
                placeholder="S"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none transition focus:border-ember-400/60"
              />
            </label>
            <label className="text-xs text-white/50">
              Name
              <input
                name="brandName"
                maxLength={40}
                autoComplete="off"
                defaultValue={student.brand_name ?? ""}
                placeholder="Study OS"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none transition focus:border-ember-400/60"
              />
            </label>
            <label className="text-xs text-white/50">
              Banner line
              <input
                name="brandTagline"
                maxLength={80}
                autoComplete="off"
                defaultValue={student.brand_tagline ?? ""}
                placeholder="A quiet exam-prep desk"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none transition focus:border-ember-400/60"
              />
            </label>
            <label className="text-xs text-white/50">
              Browser tab title
              <input
                name="brandTitle"
                maxLength={60}
                autoComplete="off"
                defaultValue={student.brand_title ?? ""}
                placeholder="Falls back to the name"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none transition focus:border-ember-400/60"
              />
            </label>
          </div>

          <div className="border-t border-white/10 pt-4">
            <h3 className="text-sm font-semibold text-white">Arena profile</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-white/50">
                Title under your name
                <input
                  name="profileTitle"
                  maxLength={40}
                  autoComplete="off"
                  defaultValue={student.profile_title ?? ""}
                  placeholder="Equipped shop title"
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none transition focus:border-ember-400/60"
                />
              </label>
              <label className="text-xs text-white/50">
                Avatar glyph
                <input
                  name="avatarGlyph"
                  maxLength={4}
                  autoComplete="off"
                  defaultValue={student.avatar_glyph ?? ""}
                  placeholder="First letter of your name"
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none transition focus:border-ember-400/60"
                />
              </label>
              <label className="text-xs text-white/50">
                Avatar colour
                <input
                  name="avatarAccent"
                  pattern="#[0-9a-fA-F]{6}"
                  maxLength={7}
                  autoComplete="off"
                  defaultValue={student.avatar_accent ?? ""}
                  placeholder="#ffd9a3"
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none transition focus:border-ember-400/60"
                />
              </label>
              <label className="text-xs text-white/50">
                Banner colour
                <input
                  name="bannerAccent"
                  pattern="#[0-9a-fA-F]{6}"
                  maxLength={7}
                  autoComplete="off"
                  defaultValue={student.banner_accent ?? ""}
                  placeholder="#ffb457"
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none transition focus:border-ember-400/60"
                />
              </label>
            </div>
            <p className="mt-2 text-[0.65rem] text-white/35">Colours take the form #rrggbb.</p>
          </div>

          <button
            type="submit"
            className="rounded-xl bg-ember-400 px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-ember-300"
          >
            Save appearance
          </button>
        </form>
      </section>

      {restored && (
        <p className="rounded-2xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">
          Desk restored.
        </p>
      )}

      <DataCard lastExportedAt={student.last_exported_at} />
    </div>
  );
}
