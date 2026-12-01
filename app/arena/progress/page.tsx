import { ArenaPending } from "@/components/arena/arena-pending";

export default function ArenaProgressPage() {
  return (
    <ArenaPending
      title="Mastery map"
      description="One calm vertical path per sheet, with a node for every topic. A node fills as you study it and marks a break when a topic needs revision."
      detail="Tapping a node offers the same controls the sheet card uses, so there is only ever one place a status changes."
    />
  );
}
