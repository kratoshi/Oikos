import type { CurrentUser, UserRole } from "../api/auth";

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Admin",
  coordinator: "Coordinator",
  membership_lead: "Membership Lead",
  call_centre_member: "Call Centre Member",
  area_leader: "Area Leader",
  cell_leader: "Cell Leader",
};

const allRoles: UserRole[] = [
  "admin",
  "coordinator",
  "membership_lead",
  "call_centre_member",
  "area_leader",
  "cell_leader",
];

export interface RouteAccess {
  roles: UserRole[];
  allowAreaLeaderWithCellLeadership?: boolean;
}

export interface NavigationItem {
  label: string;
  to: string;
  section: "Workspace" | "Administration" | "System";
  access: RouteAccess;
}

export const routeAccess = {
  dashboard: { roles: allRoles },
  firstTimers: {
    roles: ["admin", "coordinator", "membership_lead", "call_centre_member"],
  },
  followUp: {
    roles: [
      "admin",
      "coordinator",
      "membership_lead",
      "call_centre_member",
      "area_leader",
      "cell_leader",
    ],
  },
  cellGroups: { roles: ["admin", "coordinator", "area_leader", "cell_leader"] },
  attendance: {
    roles: ["admin", "coordinator", "cell_leader"],
    allowAreaLeaderWithCellLeadership: true,
  },
  reports: { roles: ["admin", "coordinator", "membership_lead", "area_leader"] },
  userInvitations: { roles: ["admin", "coordinator", "membership_lead"] },
  systemHealth: { roles: ["admin"] },
} satisfies Record<string, RouteAccess>;

export const navigationItems: NavigationItem[] = [
  {
    label: "Dashboard",
    to: "/dashboard",
    section: "Workspace",
    access: routeAccess.dashboard,
  },
  {
    label: "Follow-up",
    to: "/follow-up",
    section: "Workspace",
    access: routeAccess.followUp,
  },
  {
    label: "Cell groups",
    to: "/cell-groups",
    section: "Workspace",
    access: routeAccess.cellGroups,
  },
  {
    label: "Attendance",
    to: "/attendance",
    section: "Workspace",
    access: routeAccess.attendance,
  },
  {
    label: "Reports",
    to: "/reports",
    section: "Workspace",
    access: routeAccess.reports,
  },
  {
    label: "User invitations",
    to: "/user-invitations",
    section: "Administration",
    access: routeAccess.userInvitations,
  },
  {
    label: "System health",
    to: "/debug/health",
    section: "System",
    access: routeAccess.systemHealth,
  },
];

export function hasCellLeadership(user: CurrentUser) {
  return (
    user.role === "cell_leader" || user.capabilities?.includes("cell_leadership") === true
  );
}

export function canAccess(user: CurrentUser, access: RouteAccess) {
  if (access.roles.includes(user.role)) return true;
  return Boolean(
    access.allowAreaLeaderWithCellLeadership &&
      user.role === "area_leader" &&
      hasCellLeadership(user),
  );
}

export function navigationFor(user: CurrentUser) {
  return navigationItems.filter((item) => canAccess(user, item.access));
}
