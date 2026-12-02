import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ArenaQuestBoardView } from "@/components/arena/quest-board";
import { getArenaQuestBoard } from "@/lib/arena-quests";
import { getStudent, readSessionCookie } from "@/lib/session";

export default async function ArenaQuestsPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const board = await getArenaQuestBoard(student.id);

  return <ArenaQuestBoardView board={board} />;
}
