import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppFrame } from "./AppFrame";

const mockedLogout = vi.hoisted(() => vi.fn());
const mockedUseAuth = vi.hoisted(() => vi.fn());

vi.mock("../auth/AuthContext", () => ({
  useAuth: mockedUseAuth,
}));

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
});
