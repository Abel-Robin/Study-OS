import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ArenaQuestBoardView } from "@/components/arena/quest-board";
import { getArenaQuestBoard, type ArenaQuestBoard } from "@/lib/arena-quests";
import { cachedRead } from "@/lib/read-cache";
import { getStudent, readSessionCookie } from "@/lib/session";

const loadBoard = (studentId: string) =>
  cachedRead<ArenaQuestBoard>(`quests:${studentId}`, 30_000, () =>
    getArenaQuestBoard(studentId),
  );

export default async function ArenaQuestsPage() {
  const cookieStore = await headers();
  const student = await getStudent(await readSessionCookie(cookieStore.get("cookie")));

  if (!student) {
    redirect("/");
  }

  const board = await loadBoard(student.id);

  return <ArenaQuestBoardView board={board} />;
}
