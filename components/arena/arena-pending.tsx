export function ArenaPending({
  title,
  description,
  detail,
}: {
  title: string;
  description: string;
  detail: string;
}) {
  return (
    <section className="rounded-3xl border border-dashed border-white/15 p-6">
      <p className="text-[0.65rem] uppercase tracking-[0.22em] text-white/35">Not open yet</p>
      <h2 className="mt-2 font-display text-2xl text-white">{title}</h2>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-white/55">{description}</p>
      <p className="mt-3 max-w-xl text-xs leading-relaxed text-white/35">{detail}</p>
    </section>
  );
}
