import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import App from "./App";
import type { UserCapability, UserRole } from "./api/auth";
import { useHealth } from "./hooks/useHealth";

const mockedUseAuth = vi.hoisted(() => vi.fn());

vi.mock("./auth/AuthContext", () => ({
  useAuth: mockedUseAuth,
}));

vi.mock("./hooks/useHealth", () => ({
  useHealth: vi.fn(),
}));

const mockedUseHealth = vi.mocked(useHealth);

function healthResult(
  overrides: Record<string, unknown> = {},
): ReturnType<typeof useHealth> {
  return {
    data: { status: "ok" },
    error: null,
    isError: false,
    isPending: false,
    isSuccess: true,
    ...overrides,
  } as unknown as ReturnType<typeof useHealth>;
}

function renderRoute(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function authenticateAs(role: UserRole, capabilities?: UserCapability[]) {
  mockedUseAuth.mockReturnValue({
    user: {
      id: 1,
      username: role,
      email: `${role}@example.org`,
      first_name: "",
      last_name: "",
      role,
      capabilities,
    },
    status: "authenticated",
    isAuthenticated: true,
    login: vi.fn(),
    logout: vi.fn(),
  });
}

describe("application routes", () => {
  beforeEach(() => {
    mockedUseHealth.mockReturnValue(healthResult());
    authenticateAs("admin");
  });

  it("redirects an authenticated user away from /login", () => {
    renderRoute("/login");

    expect(
      screen.getByRole("heading", {
        name: /Every person known, connected, and cared for/i,
      }),
    ).toBeInTheDocument();
  });

  it("redirects an unauthenticated protected route to login", () => {
    mockedUseAuth.mockReturnValue({
      user: null,
      status: "unauthenticated",
      isAuthenticated: false,
      login: vi.fn(),
      logout: vi.fn(),
    });

    renderRoute("/dashboard");

    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });

  it.each([
    ["/first-timer-intake", "First-timer registration"],
    ["/accept-invite", "This invitation link is invalid"],
  ])("keeps the public route %s available without authentication", (path, heading) => {
    mockedUseAuth.mockReturnValue({
      user: null,
      status: "unauthenticated",
      isAuthenticated: false,
      login: vi.fn(),
      logout: vi.fn(),
    });

    renderRoute(path);

    expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
  });

  it("renders the dashboard and healthy API state at /dashboard", () => {
    renderRoute("/dashboard");

    expect(
      screen.getByRole("heading", {
        name: /Every person known, connected, and cared for/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("API is healthy")).toBeInTheDocument();
  });

  it("renders the successful backend payload at /debug/health", () => {
    renderRoute("/debug/health");

    expect(screen.getByText("Backend connected")).toBeInTheDocument();
    expect(screen.getByText('{"status":"ok"}')).toBeInTheDocument();
  });

  it("renders a useful error when the backend cannot be reached", () => {
    mockedUseHealth.mockReturnValue(
      healthResult({
        data: undefined,
        error: new Error("Network Error"),
        isError: true,
        isSuccess: false,
      }),
    );

    renderRoute("/debug/health");

    expect(screen.getByText("The API could not be reached.")).toBeInTheDocument();
    expect(screen.getByText("Network Error")).toBeInTheDocument();
  });

  it.each([
    ["cell_leader", "/user-invitations"],
    ["membership_lead", "/cell-groups"],
    ["area_leader", "/follow-up"],
    ["coordinator", "/debug/health"],
  ] satisfies Array<[UserRole, string]>)
    ("shows a stable 403 when a %s opens %s", (role, path) => {
      authenticateAs(role);
      renderRoute(path);

      expect(
        screen.getByRole("heading", { name: "You don’t have access to this page" }),
      ).toBeInTheDocument();
      expect(screen.getByText(path, { selector: "code" })).toBeInTheDocument();
    });

  it("allows a Coordinator to open invitation management", () => {
    authenticateAs("coordinator");
    renderRoute("/user-invitations");

    expect(screen.getByRole("heading", { name: "User invitations" })).toBeInTheDocument();
  });

  it("allows a dual-responsibility Area Leader to open leader work", () => {
    authenticateAs("area_leader", ["cell_leadership"]);
    renderRoute("/follow-up");

    expect(screen.getByRole("heading", { name: "Follow-up" })).toBeInTheDocument();
  });
});
