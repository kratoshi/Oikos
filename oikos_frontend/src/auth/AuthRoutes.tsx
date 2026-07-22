import { Navigate, Outlet, useLocation } from "react-router-dom";

import { useAuth } from "./AuthContext";

function SessionLoadingPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-stone-50 px-6">
      <p className="font-semibold text-stone-600" role="status">
        Restoring your Oikos session…
      </p>
    </main>
  );
}

export function ProtectedRoute() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === "loading") return <SessionLoadingPage />;
  if (status === "unauthenticated") {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}

export function LoginRoute() {
  const { status } = useAuth();

  if (status === "loading") return <SessionLoadingPage />;
  if (status === "authenticated") return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}
