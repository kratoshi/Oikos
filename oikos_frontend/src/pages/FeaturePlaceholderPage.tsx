interface FeaturePlaceholderPageProps {
  eyebrow: string;
  title: string;
  description: string;
  phase: string;
}

export function FeaturePlaceholderPage({
  eyebrow,
  title,
  description,
  phase,
}: FeaturePlaceholderPageProps) {
  return (
    <section className="mx-auto max-w-3xl">
      <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-700">
        {eyebrow}
      </p>
      <h1 className="mt-3 font-serif text-4xl font-bold text-stone-950">{title}</h1>
      <div className="mt-8 rounded-[2rem] border border-stone-200 bg-white p-8 shadow-sm md:p-10">
        <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-800">
          Planned for {phase}
        </span>
        <p className="mt-5 max-w-2xl text-lg leading-8 text-stone-600">{description}</p>
      </div>
    </section>
  );
}
