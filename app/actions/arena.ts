"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { claimDailyReward } from "@/lib/arena";
import { prestige, undoPrestige } from "@/lib/prestige";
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

/** Spends five stars to start a level 50 desk again. */
export async function prestigeAction(): Promise<void> {
  const student = await currentStudent();
  if (!student || student.hide_game === 1) return;

  prestige(student.id);
  revalidatePath("/", "layout");
}

/** Takes back the latest prestige while it is still inside its week. */
export async function undoPrestigeAction(): Promise<void> {
  const student = await currentStudent();
  if (!student || student.hide_game === 1) return;

  undoPrestige(student.id);
  revalidatePath("/", "layout");
}
