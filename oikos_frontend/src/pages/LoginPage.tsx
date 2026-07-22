import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { getLoginErrorMessage } from "../api/auth";
import { useAuth } from "../auth/AuthContext";

export function LoginPage() {
  const { login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const routeState = location.state as { from?: string; username?: string } | null;
  const [username, setUsername] = useState(routeState?.username ?? "");
  const [password, setPassword] = useState("");
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    void login({ username, password }).then((result) => {
      if (result.ok) {
        navigate(routeState?.from || "/dashboard", { replace: true });
      } else {
        setError(getLoginErrorMessage(result.error));
      }
      setIsSubmitting(false);
    });
  }

  return (
    <main className="grid min-h-screen place-items-center bg-emerald-950 px-6 py-12">
      <section className="w-full max-w-md rounded-[2rem] bg-white p-8 shadow-2xl md:p-10">
        <Link to="/login" className="font-serif text-2xl font-bold text-emerald-800">
          Oikos
        </Link>
        <p className="mt-10 text-sm font-bold uppercase tracking-[0.2em] text-emerald-700">
          Member access
        </p>
        <h1 className="mt-3 font-serif text-4xl font-bold">Welcome back</h1>
        <p className="mt-4 leading-7 text-stone-600">
          Sign in with your Oikos username and password.
        </p>
        <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="username" className="text-sm font-semibold text-stone-700">
              Username
            </label>
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none transition focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
            />
          </div>
          <div>
            <label htmlFor="password" className="text-sm font-semibold text-stone-700">
              Password
            </label>
            <div className="relative mt-2">
              <input
                id="password"
                name="password"
                type={isPasswordVisible ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-2xl border border-stone-300 py-3 pl-4 pr-20 outline-none transition focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
              />
              <button
                type="button"
                onClick={() => setIsPasswordVisible((visible) => !visible)}
                aria-label={isPasswordVisible ? "Hide password" : "Show password"}
                aria-pressed={isPasswordVisible}
                className="absolute inset-y-0 right-0 rounded-r-2xl px-4 text-sm font-semibold text-emerald-800 transition hover:text-emerald-950 focus:outline-none focus:ring-4 focus:ring-inset focus:ring-emerald-100"
              >
                {isPasswordVisible ? "Hide" : "Show"}
              </button>
            </div>
          </div>
          {error && (
            <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex w-full justify-center rounded-full bg-emerald-700 px-5 py-3 font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </section>
    </main>
  );
}
