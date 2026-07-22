import { useHealth } from "../hooks/useHealth";

export function HealthPage() {
  const health = useHealth();

  return (
    <section className="mx-auto max-w-2xl">
      <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-700">
        Developer diagnostics
      </p>
      <h1 className="mt-3 font-serif text-4xl font-bold">System health</h1>
      <div className="mt-8 rounded-3xl border border-stone-200 bg-white p-8 shadow-sm">
        {health.isPending && <p className="text-stone-600">Contacting the Oikos API…</p>}
        {health.isError && (
          <div className="space-y-2">
            <p className="font-semibold text-red-700">The API could not be reached.</p>
            <p className="text-sm text-stone-600">{health.error.message}</p>
          </div>
        )}
        {health.isSuccess && (
          <div className="flex items-center gap-4">
            <span className="grid size-12 place-items-center rounded-full bg-emerald-100 text-xl text-emerald-800">
              ✓
            </span>
            <div>
              <p className="font-semibold text-emerald-800">Backend connected</p>
              <code className="mt-1 block text-sm text-stone-600">
                {JSON.stringify(health.data)}
              </code>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

