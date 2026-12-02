import type { BossBoardItem, BossState } from "@/lib/bosses";
import { BOSS_STATE_LABELS } from "@/lib/bosses";

const STATE_STYLES: Record<BossState, string> = {
  active: "border-ember-400/40 bg-ember-400/10 text-ember-200",
  defeated: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  revived: "border-sky-400/40 bg-sky-400/10 text-sky-200",
};

function examHint(boss: BossBoardItem): string | null {
  if (boss.daysToExam === null) return null;
  if (boss.state === "defeated") return null;
  if (boss.daysToExam < 0) return "Exam date has passed";
  if (boss.daysToExam === 0) return "Exam is today";
  if (boss.daysToExam === 1) return "Exam tomorrow";
  return `Exam in ${boss.daysToExam} days`;
}

export function BossCard({ boss }: { boss: BossBoardItem }) {
  const percent = boss.maxHp > 0 ? Math.round((boss.hp / boss.maxHp) * 100) : 0;
  const hint = examHint(boss);

  return (
    <article className="rounded-2xl border border-white/10 bg-ink-900/60 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">{boss.name}</p>
          <p className="mt-0.5 text-[0.65rem] uppercase tracking-wider text-white/35">
            {boss.subject} · {boss.sheetTitle}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider ${STATE_STYLES[boss.state]}`}
        >
          {BOSS_STATE_LABELS[boss.state]}
        </span>
      </div>

      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-ember-500 to-ember-300"
          style={{ width: `${percent}%` }}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-white/45">
        <span>
          {boss.hp} / {boss.maxHp} HP left
        </span>
        <span>
          {boss.done}/{boss.total} topics done{hint ? ` · ${hint}` : ""}
        </span>
      </div>

      {boss.state === "revived" && boss.revivalsPaid < 3 && (
        <p className="mt-2 text-xs text-sky-200/80">
          Revived · paid {boss.revivalsPaid}/3 this season
        </p>
      )}
      {(boss.state === "revived" || boss.state === "defeated") && boss.revivalsPaid >= 3 && (
        <p className="mt-2 text-xs text-emerald-200/80">Boss revived and practised</p>
      )}
    </article>
  );
}
