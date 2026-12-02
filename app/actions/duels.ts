"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { createDuel, respondToDuel } from "@/lib/ranks";
import { getStudent, readSessionCookie } from "@/lib/session";

async function currentStudent() {
  const cookieStore = await headers();
  return getStudent(await readSessionCookie(cookieStore.get("cookie")));
}

/** The challenge form sends "groupId:opponentId" for the picked member. */
export async function createDuelAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const value = String(formData.get("opponent") ?? "");
  const [groupId, opponentId] = value.split(":");
  if (!groupId || !opponentId) return;

  createDuel(student.id, groupId, opponentId);
  revalidatePath("/arena/ranks");
}

export async function respondDuelAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const duelId = String(formData.get("duelId") ?? "");
  if (!duelId) return;

  respondToDuel(student.id, duelId, formData.get("accept") === "1");
  revalidatePath("/arena/ranks");
}
