import { ArenaPending } from "@/components/arena/arena-pending";

export default function ArenaQuestsPage() {
  return (
    <ArenaPending
      title="Daily quests"
      description="Three quests a day — one easy, one medium, one stretch — drawn from a fixed pool, plus three weeklies that reset every Monday."
      detail="Quests read the work you already log: topics moved to done, focus sessions, sheets finished. Nothing expires and nothing turns red."
    />
  );
}
