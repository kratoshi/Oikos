import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppFrame } from "./AppFrame";
import type { UserRole } from "../api/auth";
import {
  useMarkNotificationRead,
  useNotifications,
} from "../hooks/useNotifications";

const mockedLogout = vi.hoisted(() => vi.fn());
const mockedUseAuth = vi.hoisted(() => vi.fn());

vi.mock("../auth/AuthContext", () => ({
  useAuth: mockedUseAuth,
}));
vi.mock("../hooks/useNotifications", () => ({
  useNotifications: vi.fn(),
  useMarkNotificationRead: vi.fn(),
}));

const mockedUseNotifications = vi.mocked(useNotifications);
const mockedUseMarkRead = vi.mocked(useMarkNotificationRead);

describe("AppFrame", () => {
  beforeEach(() => {
    mockedLogout.mockReset();
    mockedUseAuth.mockReturnValue({
      user: {
        id: 1,
        username: "admin",
        email: "admin@example.org",
        first_name: "Ada",
        last_name: "Admin",
        role: "admin",
      },
      logout: mockedLogout,
    });
    mockedUseNotifications.mockReturnValue({
      data: { unread_count: 0, notifications: [] },
      isPending: false,
      isError: false,
      isSuccess: true,
      error: null,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useNotifications>);
    mockedUseMarkRead.mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
      variables: undefined,
    } as unknown as ReturnType<typeof useMarkNotificationRead>);
  });

  it("logs out and sends the user to login", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<AppFrame />}>
            <Route path="/dashboard" element={<h1>Dashboard</h1>} />
          </Route>
          <Route path="/login" element={<h1>Login destination</h1>} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "Log out" }));

    expect(mockedLogout).toHaveBeenCalledOnce();
    expect(
      screen.getByRole("heading", { name: "Login destination" }),
    ).toBeInTheDocument();
  });

  it("shows the signed-in identity and role", () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<AppFrame />}>
            <Route path="/dashboard" element={<h1>Dashboard</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Ada Admin")).toBeInTheDocument();
    expect(screen.getAllByText("Admin").length).toBeGreaterThan(0);
  });

  it("renders only the signed-in role's navigation", () => {
    mockedUseAuth.mockReturnValue({
      user: {
        id: 2,
        username: "membership",
        email: "membership@example.org",
        first_name: "Maya",
        last_name: "Membercare",
        role: "membership_lead",
      },
      logout: mockedLogout,
    });
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<AppFrame />}>
            <Route path="/dashboard" element={<h1>Dashboard</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    const navigation = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(navigation).getByRole("link", { name: "Follow-up" })).toBeVisible();
    expect(within(navigation).getByRole("link", { name: "Reports" })).toBeVisible();
    expect(
      within(navigation).getByRole("link", { name: "User invitations" }),
    ).toBeVisible();
    expect(
      within(navigation).getByRole("link", { name: "Cell groups" }),
    ).toBeVisible();
    expect(
      within(navigation).queryByRole("link", { name: "Attendance" }),
    ).toBeNull();
  });

  it("opens and closes the mobile navigation drawer", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<AppFrame />}>
            <Route path="/dashboard" element={<h1>Dashboard</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    const openButton = screen.getByRole("button", { name: "Open navigation" });
    await user.click(openButton);
    expect(openButton).toHaveAttribute("aria-expanded", "true");

    await user.click(screen.getByRole("button", { name: "Close navigation" }));
    expect(openButton).toHaveAttribute("aria-expanded", "false");
  });

  it.each([
    "coordinator",
    "area_leader",
    "cell_leader",
  ] satisfies UserRole[])(
    "renders the user-scoped notification inbox trigger for a %s",
    (role) => {
      mockedUseAuth.mockReturnValue({
        user: {
          id: 2,
          username: role,
          email: `${role}@example.org`,
          first_name: "",
          last_name: "",
          role,
        },
        logout: mockedLogout,
      });
      render(
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route element={<AppFrame />}>
              <Route path="/dashboard" element={<h1>Dashboard</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>,
      );

      expect(
        screen.getByRole("button", {
          name: "Notifications, 0 unread",
        }),
      ).toBeInTheDocument();
      expect(mockedUseNotifications).toHaveBeenCalled();
    },
  );
});
