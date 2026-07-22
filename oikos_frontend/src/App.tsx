import { Navigate, Route, Routes } from "react-router-dom";

import { LoginRoute, ProtectedRoute } from "./auth/AuthRoutes";
import { AppFrame } from "./components/AppFrame";
import { PublicPlaceholderPage } from "./pages/PublicPlaceholderPage";
import { DashboardPage } from "./pages/DashboardPage";
import { HealthPage } from "./pages/HealthPage";
import { LoginPage } from "./pages/LoginPage";

export default function App() {
  return (
    <Routes>
      <Route element={<LoginRoute />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>
      <Route
        path="/first-timer-intake"
        element={
          <PublicPlaceholderPage
            eyebrow="Public intake"
            title="First-timer registration"
            description="The usher intake form will be added in Phase 2. This route is public and ready for integration."
          />
        }
      />
      <Route
        path="/accept-invite"
        element={
          <PublicPlaceholderPage
            eyebrow="Account invitation"
            title="Complete your Oikos profile"
            description="Invitation acceptance will be connected in Frontend 1.3. This route remains available without signing in."
          />
        }
      />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppFrame />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/debug/health" element={<HealthPage />} />
        </Route>
      </Route>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
