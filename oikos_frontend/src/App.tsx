import { Navigate, Route, Routes } from "react-router-dom";

import { LoginRoute, ProtectedRoute } from "./auth/AuthRoutes";
import { RoleRoute } from "./auth/RoleRoute";
import { routeAccess } from "./auth/roleAccess";
import { AppFrame } from "./components/AppFrame";
import { DashboardPage } from "./pages/DashboardPage";
import { AcceptInvitePage } from "./pages/AcceptInvitePage";
import { CellGroupsPage } from "./pages/CellGroupsPage";
import { CellGroupRosterPage } from "./pages/CellGroupRosterPage";
import { FeaturePlaceholderPage } from "./pages/FeaturePlaceholderPage";
import { ForbiddenPage } from "./pages/ForbiddenPage";
import { FirstTimerIntakePage } from "./pages/FirstTimerIntakePage";
import { FollowUpPage } from "./pages/FollowUpPage";
import { HealthPage } from "./pages/HealthPage";
import { InvitationManagementPage } from "./pages/InvitationManagementPage";
import { LoginPage } from "./pages/LoginPage";

export default function App() {
  return (
    <Routes>
      <Route element={<LoginRoute />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>
      <Route
        path="/first-timer-intake"
        element={<FirstTimerIntakePage />}
      />
      <Route
        path="/accept-invite"
        element={<AcceptInvitePage />}
      />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppFrame />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/forbidden" element={<ForbiddenPage />} />
          <Route element={<RoleRoute access={routeAccess.firstTimers} />}>
            <Route
              path="/first-timers"
              element={<Navigate to="/follow-up" replace />}
            />
          </Route>
          <Route element={<RoleRoute access={routeAccess.followUp} />}>
            <Route path="/follow-up" element={<FollowUpPage />} />
          </Route>
          <Route element={<RoleRoute access={routeAccess.cellGroups} />}>
            <Route path="/cell-groups" element={<CellGroupsPage />} />
          </Route>
          <Route element={<RoleRoute access={routeAccess.cellRosters} />}>
            <Route
              path="/cell-groups/:cellGroupId"
              element={<CellGroupRosterPage />}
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
            <Route path="/user-invitations" element={<InvitationManagementPage />} />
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
