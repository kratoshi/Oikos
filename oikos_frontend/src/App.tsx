import { Navigate, Route, Routes } from "react-router-dom";

import { LoginRoute, ProtectedRoute } from "./auth/AuthRoutes";
import { RoleRoute } from "./auth/RoleRoute";
import { routeAccess } from "./auth/roleAccess";
import { AppFrame } from "./components/AppFrame";
import { DashboardPage } from "./pages/DashboardPage";
import { FeaturePlaceholderPage } from "./pages/FeaturePlaceholderPage";
import { ForbiddenPage } from "./pages/ForbiddenPage";
import { HealthPage } from "./pages/HealthPage";
import { LoginPage } from "./pages/LoginPage";
import { PublicPlaceholderPage } from "./pages/PublicPlaceholderPage";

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
          <Route path="/forbidden" element={<ForbiddenPage />} />
          <Route element={<RoleRoute access={routeAccess.firstTimers} />}>
            <Route
              path="/first-timers"
              element={
                <FeaturePlaceholderPage
                  eyebrow="Integration pipeline"
                  title="First-timers"
                  description="Capture, organize, and guide new visitors through follow-up and Cell Group assignment."
                  phase="Phase 2"
                />
              }
            />
          </Route>
          <Route element={<RoleRoute access={routeAccess.followUp} />}>
            <Route
              path="/follow-up"
              element={
                <FeaturePlaceholderPage
                  eyebrow="Care workflow"
                  title="Follow-up"
                  description="See the people who need contact, record progress, and keep every handoff visible."
                  phase="Phase 2"
                />
              }
            />
          </Route>
          <Route element={<RoleRoute access={routeAccess.cellGroups} />}>
            <Route
              path="/cell-groups"
              element={
                <FeaturePlaceholderPage
                  eyebrow="Community"
                  title="Cell groups"
                  description="Manage Cell Groups, leadership assignments, and member rosters within your scope."
                  phase="Phase 3"
                />
              }
            />
          </Route>
          <Route element={<RoleRoute access={routeAccess.attendance} />}>
            <Route
              path="/attendance"
              element={
                <FeaturePlaceholderPage
                  eyebrow="Cell meetings"
                  title="Attendance"
                  description="Submit meeting attendance and identify members who may need timely pastoral care."
                  phase="Phase 4"
                />
              }
            />
          </Route>
          <Route element={<RoleRoute access={routeAccess.reports} />}>
            <Route
              path="/reports"
              element={
                <FeaturePlaceholderPage
                  eyebrow="Ministry insight"
                  title="Reports"
                  description="Review retention, follow-up, attendance, and member-care indicators for your role."
                  phase="Phase 5"
                />
              }
            />
          </Route>
          <Route element={<RoleRoute access={routeAccess.userInvitations} />}>
            <Route
              path="/user-invitations"
              element={
                <FeaturePlaceholderPage
                  eyebrow="Administration"
                  title="User invitations"
                  description="Invite Oikos leaders and manage pending invitation access within your role."
                  phase="Frontend 1.3"
                />
              }
            />
          </Route>
          <Route element={<RoleRoute access={routeAccess.systemHealth} />}>
            <Route path="/debug/health" element={<HealthPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
