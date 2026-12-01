"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { getStudent, readSessionCookie } from "@/lib/session";

async function currentStudent() {
  const cookieStore = await headers();
  return getStudent(await readSessionCookie(cookieStore.get("cookie")));
}

/** Persists the "Hide game elements" switch. The study app is unaffected. */
export async function setHideGameAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student) return;

  const hidden = formData.get("hideGame") === "on" ? 1 : 0;
  db.prepare("UPDATE students SET hide_game = ? WHERE id = ?").run(hidden, student.id);

  revalidatePath("/", "layout");
}
