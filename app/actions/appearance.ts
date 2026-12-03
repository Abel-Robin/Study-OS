"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { appearanceFromForm, saveAppearance } from "@/lib/appearance";
import { getStudent, readSessionCookie } from "@/lib/session";

export async function saveAppearanceAction(formData: FormData): Promise<void> {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));
  if (!student) return;

  await saveAppearance(student.id, appearanceFromForm(formData));
  // The sidebar logo and the tab title live in the root layout.
  revalidatePath("/", "layout");
}
