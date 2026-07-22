import { Navigate, Route, Routes } from "react-router-dom";

import { AppFrame } from "./components/AppFrame";
import { DashboardPage } from "./pages/DashboardPage";
import { HealthPage } from "./pages/HealthPage";
import { LoginPage } from "./pages/LoginPage";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<AppFrame />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/debug/health" element={<HealthPage />} />
      </Route>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

