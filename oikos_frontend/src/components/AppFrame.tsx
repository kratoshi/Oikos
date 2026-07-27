import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";
import { navigationFor, ROLE_LABELS } from "../auth/roleAccess";
import { NotificationMenu } from "./NotificationMenu";

const sections = ["Workspace", "Administration", "System"] as const;

function initials(firstName: string, lastName: string, username: string) {
  const value = `${firstName.charAt(0)}${lastName.charAt(0)}`.trim();
  return (value || username.slice(0, 2)).toUpperCase();
}

export function AppFrame() {
  const { logout, user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  useEffect(() => setIsMenuOpen(false), [location.pathname]);

  if (!user) return null;

  const visibleNavigation = navigationFor(user);
  const displayName =
    [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username;

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  const sidebar = (
    <div className="flex h-full flex-col bg-emerald-950 px-4 py-5 text-white">
      <NavLink to="/dashboard" className="flex items-center gap-3 px-2 py-2">
        <span className="grid size-11 place-items-center rounded-2xl bg-emerald-400 text-xl font-black text-emerald-950">
          O
        </span>
        <span>
          <span className="block font-serif text-2xl font-bold leading-none">Oikos</span>
          <span className="mt-1 block text-xs text-emerald-200">People into community</span>
        </span>
      </NavLink>

      <nav className="mt-8 flex-1 overflow-y-auto" aria-label="Main navigation">
        {sections.map((section) => {
          const items = visibleNavigation.filter((item) => item.section === section);
          if (items.length === 0) return null;

          return (
            <div className="mb-7" key={section}>
              <p className="px-3 text-[0.68rem] font-bold uppercase tracking-[0.2em] text-emerald-300/70">
                {section}
              </p>
              <div className="mt-2 space-y-1">
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/dashboard"}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-semibold transition ${
                        isActive
                          ? "bg-white text-emerald-950 shadow-sm"
                          : "text-emerald-50 hover:bg-white/10 hover:text-white"
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          className={`size-2 rounded-full ${
                            isActive ? "bg-emerald-500" : "bg-emerald-300/60"
                          }`}
                        />
                        {item.label}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-white/10 pt-4">
        <div className="flex items-center gap-3 rounded-2xl bg-white/5 p-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-800 text-sm font-bold">
            {initials(user.first_name, user.last_name, user.username)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{displayName}</span>
            <span className="block truncate text-xs text-emerald-200">
              {ROLE_LABELS[user.role]}
            </span>
          </span>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="mt-2 w-full rounded-2xl px-3 py-2.5 text-left text-sm font-semibold text-emerald-100 transition hover:bg-white/10 hover:text-white"
        >
          Log out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-stone-50 text-stone-950 md:grid md:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="hidden h-screen md:sticky md:top-0 md:block">{sidebar}</aside>

      {isMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-stone-950/50 backdrop-blur-sm"
            onClick={() => setIsMenuOpen(false)}
          />
          <aside id="mobile-navigation" className="relative h-full w-[min(19rem,88vw)] shadow-2xl">
            {sidebar}
          </aside>
        </div>
      )}

      <div className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/90 backdrop-blur">
          <div className="flex h-16 items-center justify-between px-5 md:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation"
                aria-controls="mobile-navigation"
                aria-expanded={isMenuOpen}
                onClick={() => setIsMenuOpen(true)}
                className="grid size-10 place-items-center rounded-xl border border-stone-200 text-xl md:hidden"
              >
                ☰
              </button>
              <div>
                <p className="text-xs font-semibold text-stone-500">Signed in as</p>
                <p className="text-sm font-bold text-stone-800">{ROLE_LABELS[user.role]}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <NotificationMenu />
              <div className="grid size-9 place-items-center rounded-xl bg-emerald-100 text-xs font-bold text-emerald-900 md:hidden">
                {initials(user.first_name, user.last_name, user.username)}
              </div>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-5 py-8 md:px-8 md:py-10">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
