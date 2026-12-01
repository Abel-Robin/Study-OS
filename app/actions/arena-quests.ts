"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { claimArenaQuest } from "@/lib/arena-quests";
import { getStudent, readSessionCookie } from "@/lib/session";

async function currentStudent() {
  const cookieStore = await headers();
  return getStudent(await readSessionCookie(cookieStore.get("cookie")));
}

/** Claims one finished quest. A second click pays nothing. */
export async function claimArenaQuestAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student || student.hide_game === 1) return;

  const kind = String(formData.get("kind") ?? "");
  const questId = String(formData.get("questId") ?? "");
  if ((kind !== "daily" && kind !== "weekly") || !questId) return;

  claimArenaQuest(student.id, kind, questId);
  revalidatePath("/", "layout");
}
