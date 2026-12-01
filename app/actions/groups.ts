"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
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

  db.transaction(() => {
    db.prepare(
      "INSERT INTO groups (id, name, invite_code, owner_id, created_at) VALUES (?, ?, ?, ?, ?)",
    ).run(id, name, inviteCode(), student.id, now);
    db.prepare(
      "INSERT INTO group_members (group_id, student_id, joined_at) VALUES (?, ?, ?)",
    ).run(id, student.id, now);
  })();

  revalidatePath("/groups");
  redirect(`/groups/${id}`);
}

export async function joinGroupAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  if (!code) return;

  const group = db
    .prepare("SELECT id FROM groups WHERE invite_code = ?")
    .get(code) as { id: string } | undefined;

  if (!group) {
    revalidatePath("/groups");
    return;
  }

  db.prepare(
    "INSERT OR IGNORE INTO group_members (group_id, student_id, joined_at) VALUES (?, ?, ?)",
  ).run(group.id, student.id, toDateTime(new Date()));

  revalidatePath("/groups");
  redirect(`/groups/${group.id}`);
}

export async function sendGroupMessageAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const groupId = String(formData.get("groupId") ?? "");
  const body = String(formData.get("body") ?? "").trim().slice(0, 500);
  if (!groupId || !body) return;

  const member = db
    .prepare("SELECT 1 AS ok FROM group_members WHERE group_id = ? AND student_id = ?")
    .get(groupId, student.id) as { ok: number } | undefined;
  if (!member) return;

  db.prepare(
    "INSERT INTO group_messages (id, group_id, student_id, body, created_at) VALUES (?, ?, ?, ?, ?)",
  ).run(randomUUID(), groupId, student.id, body, toDateTime(new Date()));

  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/chat");
}
