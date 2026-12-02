import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { leaveGroupAction, sendGroupMessageAction } from "@/app/actions/groups";
import { claimRaidAction } from "@/app/actions/raids";
import { levelProgress } from "@/lib/award-service";
import { runSql, runSqlOne } from "@/lib/db";
import { RAID } from "@/lib/gamification";
import { getGroupRaid } from "@/lib/raids";
import { getStudent, readSessionCookie } from "@/lib/session";

interface GroupRow {
  id: string;
  name: string;
  invite_code: string;
  owner_id: string;
}

interface MemberRow {
  id: string;
  display_name: string;
  xp: number;
  streak: number;
}

interface MessageRow {
  id: string;
  body: string;
  created_at: string;
  display_name: string;
  student_id: string;
}

export default async function GroupPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const [membership, group] = await Promise.all([
    runSqlOne<{ ok: number }>(
      "SELECT 1 AS ok FROM group_members WHERE group_id = ? AND student_id = ?",
      [id, student.id],
    ),
    runSqlOne<GroupRow>(
      "SELECT id, name, invite_code FROM groups WHERE id = ?",
      [id],
    ),
  ]);

  if (!membership) {
    notFound();
  }

  if (!group) {
    notFound();
  }

  const [members, raid, messagesRaw] = await Promise.all([
    runSql<MemberRow>(
      `SELECT s.id, s.display_name, s.xp, s.streak
         FROM group_members gm
         JOIN students s ON s.id = gm.student_id
        WHERE gm.group_id = ?
        ORDER BY gm.joined_at`,
      [id],
    ),
    student.hide_game === 1 ? Promise.resolve(null) : getGroupRaid(id, student.id),
    runSql<MessageRow>(
      `SELECT m.id, m.body, m.created_at, m.student_id, s.display_name
         FROM group_messages m
         JOIN students s ON s.id = m.student_id
        WHERE m.group_id = ?
        ORDER BY m.created_at DESC
        LIMIT 100`,
      [id],
    ),
  ]);
  const messages = (messagesRaw as MessageRow[]).reverse();

  const isOwner = group.owner_id === student.id;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link
            href="/groups"
            className="text-xs uppercase tracking-[0.3em] text-ember-400 transition hover:text-ember-300"
          >
            Groups
          </Link>
          <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">{group.name}</h1>
          <p className="mt-2 text-sm text-white/50">
            {members.length} {members.length === 1 ? "member" : "members"}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3">
          <p className="text-[0.65rem] uppercase tracking-[0.22em] text-white/40">
            {isOwner ? "Owner invite code" : "Invite code"}
          </p>
          <p className="mt-1 font-mono text-lg tracking-[0.2em] text-ember-200">
            {group.invite_code}
          </p>
        </div>
      </header>

      {raid && (
        <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="max-w-xl">
              <h2 className="font-display text-xl text-white">Weekly raid</h2>
              <p className="mt-1 text-sm leading-relaxed text-white/50">
                Finish {raid.target} topics together this week. Everyone who helped can claim{" "}
                {RAID.rewardXp} XP and {RAID.rewardStars} stars.
              </p>
            </div>
            {raid.myClaimed ? (
              <span className="rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-200">
                Reward claimed
              </span>
            ) : raid.canClaim ? (
              <form action={claimRaidAction}>
                <input type="hidden" name="groupId" value={group.id} />
                <button
                  type="submit"
                  className="rounded-xl bg-ember-400 px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-ember-300"
                >
                  Claim {RAID.rewardXp} XP
                </button>
              </form>
            ) : (
              <span className="rounded-xl border border-white/10 px-4 py-2 text-sm text-white/45">
                {raid.progress}/{raid.target} topics
              </span>
            )}
          </div>

          <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-ember-500 via-ember-400 to-ember-300"
              style={{ width: `${Math.min(100, Math.round((raid.progress / Math.max(1, raid.target)) * 100))}%` }}
            />
          </div>

          <div className="mt-3 flex flex-wrap items-end justify-between gap-3 text-xs text-white/45">
            <span>
              {raid.complete
                ? "The raid is done — claim your share."
                : `${Math.max(0, raid.target - raid.progress)} topics to go this week.`}
            </span>
            <span>You finished {raid.myTopics} this week.</span>
          </div>

          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {raid.contributions.map((member) => (
              <li
                key={member.studentId}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-ink-900/60 px-3 py-1.5 text-xs"
              >
                <span className="min-w-0 truncate text-white/75">
                  {member.isSelf ? "You" : member.name}
                </span>
                <span className="shrink-0 text-white/40">
                  {member.topics} topic{member.topics === 1 ? "" : "s"}
                  {member.claimed ? " · claimed" : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <section className="flex flex-col rounded-3xl border border-white/10 bg-white/[0.03] p-5">
          <h2 className="font-display text-xl text-white">Chat</h2>

          <div className="mt-4 max-h-[26rem] flex-1 space-y-2 overflow-y-auto pr-1">
            {messages.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-white/40">
                No messages yet. Say hello.
              </p>
            ) : (
              messages.map((message) => {
                const mine = message.student_id === student.id;
                return (
                  <div
                    key={message.id}
                    className={`max-w-[85%] rounded-2xl border px-3 py-2 ${
                      mine
                        ? "ml-auto border-ember-400/30 bg-ember-400/10"
                        : "border-white/10 bg-ink-900/70"
                    }`}
                  >
                    <p className="text-[0.65rem] uppercase tracking-[0.18em] text-white/35">
                      {mine ? "You" : message.display_name} · {message.created_at.slice(11, 16)}
                    </p>
                    <p className="mt-1 break-words text-sm text-white/85">{message.body}</p>
                  </div>
                );
              })
            )}
          </div>

          <form action={sendGroupMessageAction} className="mt-4 flex items-center gap-2 border-t border-white/10 pt-4">
            <input type="hidden" name="groupId" value={group.id} />
            <label htmlFor="chatMessage" className="sr-only">
              Message
            </label>
            <input
              id="chatMessage"
              name="body"
              required
              maxLength={500}
              autoComplete="off"
              placeholder="Write a message…"
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-ink-900/80 px-3 py-2 text-sm text-white outline-none focus:border-ember-400/60"
            />
            <button
              type="submit"
              className="rounded-xl bg-ember-400 px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-ember-300"
            >
              Send
            </button>
          </form>
        </section>

        <aside className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
          <h2 className="font-display text-xl text-white">Members</h2>

          <div className="mt-3 flex items-center gap-2">
            <p className="text-[0.65rem] uppercase tracking-[0.22em] text-white/40">
              {isOwner ? "Owner invite code" : "Invite code"}
            </p>
            <code className="rounded-xl border border-white/10 bg-ink-900/80 px-3 py-1.5 text-sm font-mono tracking-[0.2em] text-ember-200">
              {group.invite_code}
            </code>
          </div>

          <ul className="mt-3 space-y-2">
            {members.map((member) => {
              const progress = levelProgress(member.xp);
              const isSelf = member.id === student.id;
              return (
                <li
                  key={member.id}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-white/10 bg-ink-900/60 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm text-white/85">
                      {member.display_name}
                      {isSelf && (
                        <span className="ml-1 text-xs text-white/35">(you)</span>
                      )}
                    </p>
                    <p className="mt-0.5 text-[0.68rem] text-white/40">
                      Level {progress.level} · {progress.rank}
                    </p>
                  </div>
                  {isSelf ? (
                    <form action={leaveGroupAction} className="shrink-0">
                      <input type="hidden" name="groupId" value={group.id} />
                      <button
                        type="submit"
                        className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-white/60 transition hover:bg-white/10 hover:text-white"
                      >
                        Leave
                      </button>
                    </form>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </div>
  );
}
