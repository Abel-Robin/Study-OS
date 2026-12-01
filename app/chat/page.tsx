import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getStudent, readSessionCookie } from "@/lib/session";

interface ChatGroupRow {
  id: string;
  name: string;
  member_count: number;
  last_message: string | null;
  last_message_at: string | null;
}

export default async function ChatPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const groups = db
    .prepare(
      `SELECT g.id, g.name,
              (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id) AS member_count,
              (SELECT body FROM group_messages gm WHERE gm.group_id = g.id ORDER BY gm.created_at DESC LIMIT 1) AS last_message,
              (SELECT created_at FROM group_messages gm WHERE gm.group_id = g.id ORDER BY gm.created_at DESC LIMIT 1) AS last_message_at
         FROM groups g
         JOIN group_members me ON me.group_id = g.id AND me.student_id = ?
        ORDER BY last_message_at DESC NULLS LAST, g.created_at DESC`,
    )
    .all(student.id) as ChatGroupRow[];

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs uppercase tracking-[0.35em] text-ember-400">Chat</p>
        <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">
          Chat lives inside each group.
        </h1>
        <p className="mt-2 text-sm text-white/50">
          Pick a group to open its conversation.
        </p>
      </header>

      {groups.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/15 p-10 text-center">
          <p className="text-sm text-white/60">No conversations yet.</p>
          <Link
            href="/groups"
            className="mt-4 inline-block rounded-xl bg-ember-400 px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-ember-300"
          >
            Find a group
          </Link>
        </div>
      ) : (
        <ul className="grid gap-3">
          {groups.map((group) => (
            <li key={group.id}>
              <Link
                href={`/groups/${group.id}`}
                className="flex items-center justify-between gap-4 rounded-3xl border border-white/10 bg-white/[0.035] p-5 transition hover:border-white/25"
              >
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold text-white">{group.name}</h2>
                  <p className="mt-1 truncate text-xs text-white/45">
                    {group.last_message ?? "No messages yet"}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[0.65rem] uppercase tracking-[0.18em] text-white/35">
                    {group.member_count} {group.member_count === 1 ? "member" : "members"}
                  </p>
                  {group.last_message_at && (
                    <p className="mt-1 text-[0.68rem] text-white/30">
                      {group.last_message_at.slice(0, 10)}
                    </p>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
