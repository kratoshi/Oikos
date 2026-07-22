import { describe, expect, it } from "vitest";

import type { CurrentUser, UserCapability, UserRole } from "../api/auth";
import { navigationFor } from "./roleAccess";

function user(role: UserRole, capabilities?: UserCapability[]): CurrentUser {
  return {
    id: 1,
    username: role,
    email: `${role}@example.org`,
    first_name: "",
    last_name: "",
    role,
    capabilities,
  };
}

function labelsFor(role: UserRole, capabilities?: UserCapability[]) {
  return navigationFor(user(role, capabilities)).map((item) => item.label);
}

describe("role navigation", () => {
  it.each([
    [
      "admin",
      [
        "Dashboard",
        "First-timers",
        "Follow-up",
        "Cell groups",
        "Attendance",
        "Reports",
        "User invitations",
        "System health",
      ],
    ],
    [
      "coordinator",
      [
        "Dashboard",
        "First-timers",
        "Follow-up",
        "Cell groups",
        "Attendance",
        "Reports",
        "User invitations",
      ],
    ],
    ["membership_lead", ["Dashboard", "First-timers", "Follow-up", "Reports"]],
    ["area_leader", ["Dashboard", "Cell groups", "Reports"]],
    ["cell_leader", ["Dashboard", "Follow-up", "Cell groups", "Attendance"]],
  ] satisfies Array<[UserRole, string[]]>)
    ("shows only the %s navigation", (role, expectedLabels) => {
      expect(labelsFor(role)).toEqual(expectedLabels);
    });

  it("adds leader work for an Area Leader who personally leads a cell", () => {
    expect(labelsFor("area_leader", ["cell_leadership"])).toEqual([
      "Dashboard",
      "Follow-up",
      "Cell groups",
      "Attendance",
      "Reports",
    ]);
  });
});
