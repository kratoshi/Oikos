import { Link, useLocation } from "react-router-dom";

export function ForbiddenPage() {
  const location = useLocation();
  const state = location.state as { from?: string } | null;

  return (
    <section className="mx-auto max-w-2xl py-10 text-center">
      <span className="mx-auto grid size-16 place-items-center rounded-3xl bg-amber-100 text-2xl font-bold text-amber-900">
        403
      </span>
      <p className="mt-8 text-sm font-bold uppercase tracking-[0.2em] text-emerald-700">
        Access restricted
      </p>
      <h1 className="mt-3 font-serif text-4xl font-bold">You don’t have access to this page</h1>
      <p className="mx-auto mt-5 max-w-lg leading-7 text-stone-600">
        Your Oikos role does not include this workspace. If you believe this is a
        mistake, ask an administrator to review your account.
      </p>
      {state?.from && (
        <p className="mt-4 text-sm text-stone-500">
          Requested page: <code>{state.from}</code>
        </p>
      )}
      <Link
        to="/dashboard"
        className="mt-8 inline-flex rounded-full bg-emerald-700 px-6 py-3 font-semibold text-white transition hover:bg-emerald-800"
      >
        Return to dashboard
      </Link>
    </section>
  );
}
