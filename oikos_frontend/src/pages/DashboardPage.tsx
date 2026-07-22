import { Link } from "react-router-dom";

import { useHealth } from "../hooks/useHealth";

export function DashboardPage() {
  const health = useHealth();

  return (
    <div className="space-y-10">
      <section className="grid gap-8 rounded-[2rem] bg-emerald-950 px-8 py-10 text-white shadow-xl shadow-emerald-950/10 md:grid-cols-[1.4fr_0.6fr] md:px-12">
        <div>
          <p className="mb-4 text-sm font-bold uppercase tracking-[0.22em] text-emerald-300">
            Phase 0 foundation
          </p>
          <h1 className="max-w-2xl font-serif text-4xl font-bold leading-tight md:text-6xl">
            Every person known, connected, and cared for.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-emerald-100">
            Oikos will help the church guide first-timers from their first visit into a
            healthy cell community.
          </p>
        </div>
        <div className="self-end rounded-3xl border border-white/10 bg-white/10 p-6">
          <p className="text-sm font-medium text-emerald-200">Backend connection</p>
          <div className="mt-3 flex items-center gap-3">
            <span
              className={`size-3 rounded-full ${
                health.isSuccess
                  ? "bg-lime-300"
                  : health.isError
                    ? "bg-red-300"
                    : "animate-pulse bg-amber-300"
              }`}
            />
            <span className="text-lg font-semibold">
              {health.isSuccess
                ? "API is healthy"
                : health.isError
                  ? "API is unavailable"
                  : "Checking API…"}
            </span>
          </div>
          <Link
            className="mt-5 inline-block text-sm font-semibold text-white underline decoration-emerald-400 underline-offset-4"
            to="/debug/health"
          >
            View connection details
          </Link>
        </div>
      </section>

      <section>
        <h2 className="font-serif text-3xl font-bold">The integration journey</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {[
            ["01", "Welcome", "Capture each first-timer with care and accuracy."],
            ["02", "Connect", "Coordinate timely follow-up and cell assignment."],
            ["03", "Nurture", "Notice absence early and support pastoral care."],
          ].map(([number, title, copy]) => (
            <article key={number} className="rounded-3xl border border-stone-200 bg-white p-6">
              <span className="text-sm font-bold text-emerald-700">{number}</span>
              <h3 className="mt-8 font-serif text-2xl font-bold">{title}</h3>
              <p className="mt-2 leading-7 text-stone-600">{copy}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

