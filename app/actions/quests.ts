"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { awardQuest } from "@/lib/gamification";
import { getStudent, readSessionCookie } from "@/lib/session";
import type { AwardQuestResult, QuestDifficulty, QuestKind } from "@/lib/types";

export async function completeQuestAction(
  kind: QuestKind,
  difficulty: QuestDifficulty,
): Promise<AwardQuestResult> {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    return {
      ok: false,
      reason: "Your session expired. Sign in again from the dashboard.",
      xp: 0,
      stars: 0,
      achievementXp: 0,
      achievementStars: 0,
      achievements: [],
      alreadyCompleted: false,
    };
  }

  const result = await awardQuest(student.id, kind, difficulty);

  revalidatePath("/focus");

  return result;
}
