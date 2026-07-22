import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LoginPage } from "./LoginPage";

const mockedLogin = vi.hoisted(() => vi.fn());

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({
    user: null,
    status: "unauthenticated",
    isAuthenticated: false,
    login: mockedLogin,
    logout: vi.fn(),
  }),
}));

function renderLogin(initialEntry: string | { pathname: string; state?: unknown } = "/login") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<h1>Dashboard destination</h1>} />
        <Route path="/debug/health" element={<h1>Health destination</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("LoginPage", () => {
  beforeEach(() => mockedLogin.mockReset());

  it("submits credentials and redirects to the dashboard", async () => {
    mockedLogin.mockResolvedValue({ ok: true, user: {} });
    const user = userEvent.setup();
    renderLogin();

    await user.type(screen.getByLabelText("Username"), "coordinator");
    await user.type(screen.getByLabelText("Password"), "ValidPass123!");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(mockedLogin).toHaveBeenCalledWith({
      username: "coordinator",
      password: "ValidPass123!",
    });
    expect(
      await screen.findByRole("heading", { name: "Dashboard destination" }),
    ).toBeInTheDocument();
  });

  it("returns to the originally requested protected route", async () => {
    mockedLogin.mockResolvedValue({ ok: true, user: {} });
    const user = userEvent.setup();
    renderLogin({ pathname: "/login", state: { from: "/debug/health" } });

    await user.type(screen.getByLabelText("Username"), "admin");
    await user.type(screen.getByLabelText("Password"), "ValidPass123!");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByRole("heading", { name: "Health destination" }),
    ).toBeInTheDocument();
  });

  it("shows an inline error and remains on login for invalid credentials", async () => {
    mockedLogin.mockResolvedValue({
      ok: false,
      error: {
        isAxiosError: true,
        response: { status: 401, data: { detail: "No active account found" } },
      },
    });
    const user = userEvent.setup();
    renderLogin();

    await user.type(screen.getByLabelText("Username"), "wrong");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The username or password is incorrect.",
    );
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  });
});
