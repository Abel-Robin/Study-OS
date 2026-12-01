import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createGroupAction, joinGroupAction } from "@/app/actions/groups";
import { db } from "@/lib/db";
import { getStudent, readSessionCookie } from "@/lib/session";

interface GroupRow {
  id: string;
  name: string;
  invite_code: string;
  member_count: number;
}

export default async function GroupsPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const groups = db
    .prepare(
      `SELECT g.id, g.name, g.invite_code,
              (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id) AS member_count
         FROM groups g
         JOIN group_members me ON me.group_id = g.id AND me.student_id = ?
        ORDER BY g.created_at DESC`,
    )
    .all(student.id) as GroupRow[];

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs uppercase tracking-[0.35em] text-ember-400">Groups</p>
        <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">Study with people.</h1>
        <p className="mt-2 text-sm text-white/50">
          A group holds its own chat. Share the invite code to bring someone in.
        </p>
      </header>

      <section className="grid gap-3 sm:grid-cols-2">
        <form
          action={createGroupAction}
          className="rounded-3xl border border-white/10 bg-white/[0.035] p-5"
        >
          <h2 className="text-sm font-semibold text-white">Start a group</h2>
          <p className="mt-1 text-xs text-white/45">You become the first member.</p>
          <label htmlFor="groupName" className="mt-4 block text-xs text-white/40">
            Group name
            <input
              id="groupName"
              name="name"
              required
              maxLength={60}
              placeholder="Physics finals"
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            />
          </label>
          <button
            type="submit"
            className="mt-3 w-full rounded-xl bg-ember-400 px-3 py-2 text-sm font-semibold text-ink-950 transition hover:bg-ember-300"
          >
            Create group
          </button>
        </form>

        <form
          action={joinGroupAction}
          className="rounded-3xl border border-white/10 bg-white/[0.035] p-5"
        >
          <h2 className="text-sm font-semibold text-white">Join with a code</h2>
          <p className="mt-1 text-xs text-white/45">Eight characters, case does not matter.</p>
          <label htmlFor="inviteCode" className="mt-4 block text-xs text-white/40">
            Invite code
            <input
              id="inviteCode"
              name="code"
              required
              maxLength={12}
              autoComplete="off"
              placeholder="A1B2C3D4"
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm uppercase tracking-[0.2em] text-white outline-none focus:border-ember-400/60"
            />
          </label>
          <button
            type="submit"
            className="mt-3 w-full rounded-xl border border-white/15 px-3 py-2 text-sm text-white/75 transition hover:bg-white/10 hover:text-white"
          >
            Join group
          </button>
        </form>
      </section>

      {groups.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/15 p-10 text-center">
          <p className="text-sm text-white/60">
            You are not in a group yet. Create one or ask for an invite code.
          </p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {groups.map((group) => (
            <li key={group.id}>
              <Link
                href={`/groups/${group.id}`}
                className="flex h-full flex-col justify-between rounded-3xl border border-white/10 bg-white/[0.035] p-5 transition hover:border-white/25"
              >
                <div>
                  <h3 className="text-lg font-semibold text-white">{group.name}</h3>
                  <p className="mt-1 text-xs text-white/45">
                    {group.member_count} {group.member_count === 1 ? "member" : "members"}
                  </p>
                </div>
                <p className="mt-4 text-[0.65rem] uppercase tracking-[0.22em] text-white/35">
                  Chat inside
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
