"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { claimRaidReward } from "@/lib/raids";
import { getStudent, readSessionCookie } from "@/lib/session";

async function currentStudent() {
  const cookieStore = await headers();
  return getStudent(await readSessionCookie(cookieStore.get("cookie")));
}

/** Pays this week's raid once to a member who contributed. */
export async function claimRaidAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student || student.hide_game === 1) return;

  const groupId = String(formData.get("groupId") ?? "");
  if (!groupId) return;

  claimRaidReward(student.id, groupId);
  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/", "layout");
}
