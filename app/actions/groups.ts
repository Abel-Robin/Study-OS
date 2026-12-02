"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { runSql, runSqlOne, runSqlExec } from "@/lib/db";
import { toDateTime } from "@/lib/quests";
import { getStudent, readSessionCookie } from "@/lib/session";

async function currentStudent() {
  const cookieStore = await headers();
  return getStudent(await readSessionCookie(cookieStore.get("cookie")));
}

function inviteCode(): string {
  return randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
}

export async function createGroupAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const name = String(formData.get("name") ?? "").trim().slice(0, 60);
  if (!name) return;

  const id = randomUUID();
  const now = toDateTime(new Date());

  await runSqlExec(
    "INSERT INTO groups (id, name, invite_code, owner_id, created_at) VALUES (?, ?, ?, ?, ?)",
    [id, name, inviteCode(), student.id, now],
  );
  await runSqlExec(
    "INSERT INTO group_members (group_id, student_id, joined_at) VALUES (?, ?, ?)",
    [id, student.id, now],
  );

  revalidatePath("/groups");
  redirect(`/groups/${id}`);
}

export async function joinGroupAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  if (!code) return;

  const group = (await runSqlOne<{ id: string }>(
    "SELECT id FROM groups WHERE invite_code = ?",
    [code],
  )) as { id: string } | undefined;

  if (!group) {
    revalidatePath("/groups");
    return;
  }

  await runSqlExec(
    "INSERT INTO group_members (group_id, student_id, joined_at) VALUES (?, ?, ?) ON CONFLICT (group_id, student_id) DO NOTHING",
    [group.id, student.id, toDateTime(new Date())],
  );

  revalidatePath("/groups");
  redirect(`/groups/${group.id}`);
}

export async function leaveGroupAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const groupId = String(formData.get("groupId") ?? "");
  if (!groupId) return;

  const removed = await runSql(
    "DELETE FROM group_members WHERE group_id = ? AND student_id = ? RETURNING group_id",
    [groupId, student.id],
  );

  if (removed.length === 0) {
    revalidatePath("/groups");
    return;
  }

  const memberCountRows = (await runSql<{ c: number }>(
    "SELECT COUNT(*) AS c FROM group_members WHERE group_id = ?",
    [groupId],
  )) as { c: number }[];
  const memberCount = memberCountRows[0]?.c ?? 0;
  if (memberCount === 0) {
    await runSqlExec("DELETE FROM groups WHERE id = ?", [groupId]);
    await runSqlExec("DELETE FROM group_messages WHERE group_id = ?", [groupId]);
    await runSqlExec("DELETE FROM group_raids WHERE group_id = ?", [groupId]);
  }

  revalidatePath("/groups");
  revalidatePath("/groups/[id]");
  redirect("/groups");
}

export async function sendGroupMessageAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const groupId = String(formData.get("groupId") ?? "");
  const body = String(formData.get("body") ?? "").trim().slice(0, 500);
  if (!groupId || !body) return;

  const member = await runSqlOne<{ ok: number }>(
    "SELECT 1 AS ok FROM group_members WHERE group_id = ? AND student_id = ?",
    [groupId, student.id],
  );
  if (!member) return;

  await runSqlExec(
    "INSERT INTO group_messages (id, group_id, student_id, body, created_at) VALUES (?, ?, ?, ?, ?)",
    [randomUUID(), groupId, student.id, body, toDateTime(new Date())],
  );

  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/chat");
}
