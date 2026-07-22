import { Navigate, Outlet, useLocation } from "react-router-dom";

import { useAuth } from "./AuthContext";
import { canAccess, type RouteAccess } from "./roleAccess";

export function RoleRoute({ access }: { access: RouteAccess }) {
  const { user } = useAuth();
  const location = useLocation();

  if (!user || !canAccess(user, access)) {
    return (
      <Navigate
        to="/forbidden"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return <Outlet />;
}
