"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { buyShopItem, buyStreakFreeze, equipShopItem } from "@/lib/shop";
import { getStudent, readSessionCookie } from "@/lib/session";

async function currentStudent() {
  const cookieStore = await headers();
  return getStudent(await readSessionCookie(cookieStore.get("cookie")));
}

function refresh(): void {
  revalidatePath("/", "layout");
  revalidatePath("/arena");
  revalidatePath("/arena/shop");
  revalidatePath("/arena/collection");
}

export async function buyShopItemAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student || student.hide_game === 1) return;

  const key = String(formData.get("itemKey") ?? "");
  if (!key) return;

  await buyShopItem(student.id, key);
  refresh();
}

export async function equipShopItemAction(formData: FormData): Promise<void> {
  const student = await currentStudent();
  if (!student || student.hide_game === 1) return;

  const key = String(formData.get("itemKey") ?? "");
  if (!key) return;

  await equipShopItem(student.id, key);
  refresh();
}

export async function buyStreakFreezeAction(): Promise<void> {
  const student = await currentStudent();
  if (!student || student.hide_game === 1) return;

  await buyStreakFreeze(student.id);
  refresh();
}
