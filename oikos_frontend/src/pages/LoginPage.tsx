import { Link } from "react-router-dom";

export function LoginPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-emerald-950 px-6 py-12">
      <section className="w-full max-w-md rounded-[2rem] bg-white p-8 shadow-2xl md:p-10">
        <Link to="/dashboard" className="font-serif text-2xl font-bold text-emerald-800">
          Oikos
        </Link>
        <p className="mt-10 text-sm font-bold uppercase tracking-[0.2em] text-emerald-700">
          Phase 1 preview
        </p>
        <h1 className="mt-3 font-serif text-4xl font-bold">Welcome back</h1>
        <p className="mt-4 leading-7 text-stone-600">
          Authentication will be connected in Phase 1. The routed login shell is ready.
        </p>
        <Link
          to="/dashboard"
          className="mt-8 inline-flex w-full justify-center rounded-full bg-emerald-700 px-5 py-3 font-semibold text-white hover:bg-emerald-800"
        >
          Return to dashboard
        </Link>
      </section>
    </main>
  );
}

