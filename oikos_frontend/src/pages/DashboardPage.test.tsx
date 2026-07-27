import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UserRole } from "../api/auth";
import { useReportSummary } from "../hooks/useReports";
import { reportSummaryFor } from "../test/reportSummary";
import { DashboardPage } from "./DashboardPage";

const mockedUseAuth = vi.hoisted(() => vi.fn());

vi.mock("../auth/AuthContext", () => ({
  useAuth: mockedUseAuth,
}));
vi.mock("../hooks/useReports", () => ({
  useReportSummary: vi.fn(),
}));

const mockedUseSummary = vi.mocked(useReportSummary);

function authenticateAs(role: UserRole) {
  mockedUseAuth.mockReturnValue({
    user: {
      id: 1,
      username: role,
      email: `${role}@example.org`,
      first_name: role === "admin" ? "Ada" : "",
      last_name: "",
      role,
    },
  });
}

function summaryResult(
  role: UserRole,
  overrides: Record<string, unknown> = {},
): ReturnType<typeof useReportSummary> {
  return {
    data: reportSummaryFor(role),
    isPending: false,
    isError: false,
    isSuccess: true,
    error: null,
    refetch: vi.fn(),
    ...overrides,
  } as unknown as ReturnType<typeof useReportSummary>;
}

function renderPage() {
  return render(
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  );
}

describe("DashboardPage", () => {
  beforeEach(() => {
    authenticateAs("admin");
    mockedUseSummary.mockReturnValue(summaryResult("admin"));
  });

  it("renders church-wide metrics, quick actions, and direct care links", () => {
    renderPage();

    expect(
      screen.getByRole("heading", { name: "Welcome back, Ada." }),
    ).toBeInTheDocument();
    expect(screen.getByText("12", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("70.0%")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Record attendance/ }),
    ).toHaveAttribute("href", "/attendance");
    expect(
      screen.getByRole("link", { name: /View reports/ }),
    ).toHaveAttribute("href", "/reports");
    expect(
      screen.getByRole("link", { name: /Bola Member/ }),
    ).toHaveAttribute("href", "/members/12");
  });

  it("toggles conversion between this month and all time", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.getByText("50.0%")).toBeInTheDocument();
    expect(
      screen.getByText("+10.0 percentage points from last month"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "All time" }));

    expect(screen.getByText("60.0%")).toBeInTheDocument();
    expect(
      screen.queryByText("+10.0 percentage points from last month"),
    ).toBeNull();
  });

  it.each([
    ["admin", true, true],
    ["coordinator", true, true],
    ["area_leader", true, true],
    ["cell_leader", true, true],
    ["membership_lead", false, true],
    ["call_centre_member", false, false],
  ] satisfies Array<[UserRole, boolean, boolean]>)(
    "renders only the dashboard sections authorized for %s",
    (role, hasCellMinistry, hasConversion) => {
      authenticateAs(role);
      mockedUseSummary.mockReturnValue(summaryResult(role));
      const { container } = renderPage();

      expect(
        Boolean(screen.queryByText("Attendance and care")),
      ).toBe(hasCellMinistry);
      expect(
        Boolean(
          screen.queryByRole("group", { name: "Conversion period" }),
        ),
      ).toBe(hasConversion);
      expect(
        container.querySelectorAll('a[href="/reports"]').length > 0,
      ).toBe(role !== "call_centre_member");
    },
  );

  it("keeps the Call Centre dashboard focused on pipeline work", () => {
    authenticateAs("call_centre_member");
    mockedUseSummary.mockReturnValue(summaryResult("call_centre_member"));
    const { container } = renderPage();

    expect(screen.getByText("Follow-up funnel")).toBeInTheDocument();
    expect(screen.getByText("Overdue follow-ups")).toBeInTheDocument();
    expect(screen.queryByText("First-timer retention")).toBeNull();
    expect(screen.queryByText("Members needing care")).toBeNull();
    expect(container.querySelector('a[href="/reports"]')).toBeNull();
  });

  it("shows loading and retryable error states", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mockedUseSummary.mockReturnValue(
      summaryResult("admin", {
        data: undefined,
        isPending: true,
        isSuccess: false,
      }),
    );
    const { rerender } = renderPage();
    expect(
      screen.getByRole("status", { name: "Loading dashboard metrics…" }),
    ).toBeInTheDocument();

    mockedUseSummary.mockReturnValue(
      summaryResult("admin", {
        data: undefined,
        isPending: false,
        isError: true,
        isSuccess: false,
        refetch,
      }),
    );
    rerender(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledOnce();
  });
});
