import { NavLink, Outlet } from "react-router-dom";

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-full px-4 py-2 text-sm font-semibold transition ${
    isActive
      ? "bg-emerald-700 text-white"
      : "text-stone-600 hover:bg-stone-100 hover:text-stone-950"
  }`;

export function AppFrame() {
  return (
    <div className="min-h-screen bg-stone-50 text-stone-950">
      <header className="border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <NavLink to="/dashboard" className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-2xl bg-emerald-700 text-lg font-bold text-white">
              O
            </span>
            <span>
              <span className="block font-serif text-xl font-bold leading-none">Oikos</span>
              <span className="text-xs text-stone-500">People into community</span>
            </span>
          </NavLink>
          <nav className="flex items-center gap-2" aria-label="Main navigation">
            <NavLink to="/dashboard" className={navLinkClass}>
              Dashboard
            </NavLink>
            <NavLink to="/debug/health" className={navLinkClass}>
              System health
            </NavLink>
            <NavLink to="/login" className={navLinkClass}>
              Login
            </NavLink>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-12">
        <Outlet />
      </main>
    </div>
  );
}

