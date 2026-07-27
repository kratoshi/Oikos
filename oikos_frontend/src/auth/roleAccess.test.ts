import { describe, expect, it } from "vitest";

import type { CurrentUser, UserRole } from "../api/auth";
import { navigationFor } from "./roleAccess";

function user(role: UserRole): CurrentUser {
  return {
    id: 1,
    username: role,
    email: `${role}@example.org`,
    first_name: "",
    last_name: "",
    role,
  };
}

function labelsFor(role: UserRole) {
  return navigationFor(user(role)).map((item) => item.label);
}

describe("role navigation", () => {
  it.each([
    [
      "admin",
      [
        "Dashboard",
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
        "Follow-up",
        "Cell groups",
        "Attendance",
        "Reports",
        "User invitations",
      ],
    ],
    [
      "membership_lead",
      ["Dashboard", "Follow-up", "Cell groups", "Reports", "User invitations"],
    ],
    ["call_centre_member", ["Dashboard", "Follow-up", "Cell groups"]],
    [
      "area_leader",
      ["Dashboard", "Follow-up", "Cell groups", "Attendance", "Reports"],
    ],
    [
      "cell_leader",
      ["Dashboard", "Follow-up", "Cell groups", "Attendance", "Reports"],
    ],
  ] satisfies Array<[UserRole, string[]]>)
    ("shows only the %s navigation", (role, expectedLabels) => {
      expect(labelsFor(role)).toEqual(expectedLabels);
    });

  it("gives every Area Leader the Cell Leader work for supervised cells", () => {
    expect(labelsFor("area_leader")).toEqual([
      "Dashboard",
      "Follow-up",
      "Cell groups",
      "Attendance",
      "Reports",
    ]);
  });
});
