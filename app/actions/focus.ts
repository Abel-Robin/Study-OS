"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { recordFocusSession } from "@/lib/award-service";
import { getStudent, readSessionCookie } from "@/lib/session";
import type { FocusSessionResult } from "@/lib/types";

export async function recordFocusSessionAction(
  minutes: number,
): Promise<FocusSessionResult> {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    return {
      ok: false,
      reason: "Your session expired. Sign in again from the dashboard.",
      minutes: 0,
      xp: 0,
      stars: 0,
      multiplier: 1,
      streak: 0,
      longestStreak: 0,
      freezesUsed: 0,
      level: 1,
      rank: "Apprentice",
      achievements: [],
    };
  }

  // The write must finish before the paths are revalidated, otherwise the
  // refreshed pages can render the row this session has not inserted yet.
  const result = await recordFocusSession(student.id, minutes);

  revalidatePath("/focus");
  revalidatePath("/");

  return result;
}
