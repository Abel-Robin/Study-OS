"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { runSqlExec } from "@/lib/db";
import { getStudent, readSessionCookie } from "@/lib/session";

async function currentStudent() {
  const cookieStore = await headers();
  return getStudent(await readSessionCookie(cookieStore.get("cookie")));
}

/** Shows or hides the student on their groups' week and season boards. */
export async function setGroupVisibilityAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const visible = formData.get("visible") === "1";
  await runSqlExec("UPDATE students SET show_on_leaderboard = ? WHERE id = ?", [
    visible ? 1 : 0,
    student.id,
  ]);

  revalidatePath("/arena/ranks");
}
