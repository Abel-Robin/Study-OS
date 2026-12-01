"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { claimDailyReward } from "@/lib/arena";
import { getStudent, readSessionCookie } from "@/lib/session";

async function currentStudent() {
  const cookieStore = await headers();
  return getStudent(await readSessionCookie(cookieStore.get("cookie")));
}

/** Claims today's reward. A second click in the same day grants nothing. */
export async function claimDailyRewardAction(): Promise<void> {
  const student = await currentStudent();
  if (!student || student.hide_game === 1) return;

  claimDailyReward(student.id);
  revalidatePath("/", "layout");
}
