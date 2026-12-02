"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { claimArenaQuest, type ClaimQuestState } from "@/lib/arena-quests";
import { ensureBadges } from "@/lib/badges";
import { getStudent, readSessionCookie } from "@/lib/session";

async function currentStudent() {
  const cookieStore = await headers();
  return getStudent(await readSessionCookie(cookieStore.get("cookie")));
}

/**
 * Claims one finished quest and reports the XP and stars that were actually
 * credited, not the advertised reward. A second click pays nothing and says so.
 */
export async function claimArenaQuestAction(
  _previous: ClaimQuestState | null,
  formData: FormData,
): Promise<ClaimQuestState> {
  const questId = String(formData.get("questId") ?? "");
  const kind = String(formData.get("kind") ?? "");
  const refused = (reason: string): ClaimQuestState => ({
    questId,
    ok: false,
    reason,
    xp: 0,
    stars: 0,
    banked: 0,
  });

  const student = await currentStudent();
  if (!student) return refused("Your session ended — open the desk again.");
  if (student.hide_game === 1) return refused("Game elements are hidden in Settings.");
  if ((kind !== "daily" && kind !== "weekly" && kind !== "monthly") || !questId) {
    return refused("That quest could not be claimed.");
  }

  const result = await claimArenaQuest(student.id, kind, questId);
  await ensureBadges(student.id);
  revalidatePath("/", "layout");

  return {
    questId,
    ok: result.ok,
    reason: result.reason,
    xp: result.xp,
    stars: result.stars,
    banked: result.banked,
  };
}
