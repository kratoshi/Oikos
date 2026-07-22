import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import App from "./App";
import { useHealth } from "./hooks/useHealth";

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

describe("Phase 0 routes", () => {
  beforeEach(() => {
    mockedUseHealth.mockReturnValue(healthResult());
  });

  it("renders the login placeholder at /login", () => {
    renderRoute("/login");

    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(screen.getByText(/Authentication will be connected in Phase 1/i)).toBeInTheDocument();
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
});

