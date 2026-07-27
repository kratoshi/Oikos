import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useReportSummary } from "../hooks/useReports";
import { reportSummary, reportSummaryFor } from "../test/reportSummary";
import { ReportsPage } from "./ReportsPage";

vi.mock("../hooks/useReports", () => ({
  useReportSummary: vi.fn(),
}));

const mockedUseSummary = vi.mocked(useReportSummary);

function result(
  data: typeof reportSummary | undefined = reportSummary,
  overrides: Record<string, unknown> = {},
): ReturnType<typeof useReportSummary> {
  return {
    data,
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
      <ReportsPage />
    </MemoryRouter>,
  );
}

describe("ReportsPage", () => {
  beforeEach(() => {
    mockedUseSummary.mockReturnValue(result());
  });

  it("renders detailed first-timer, cell, welfare, and status reports", () => {
    renderPage();

    expect(
      screen.getByRole("heading", { name: "Reports" }),
    ).toBeInTheDocument();
    expect(screen.getByText("First-timer outcomes")).toBeInTheDocument();
    expect(screen.getByText("Cell-by-cell performance")).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(
      within(table).getByRole("link", { name: "Grace Cell" }),
    ).toHaveAttribute("href", "/cell-groups/7");
    expect(
      screen.getAllByRole("link", { name: "Bola Member" })[0],
    ).toHaveAttribute("href", "/members/12");
    expect(screen.getByText("Recovered to Active")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Chidi Member" })).toHaveAttribute(
      "href",
      "/members/13",
    );
  });

  it("supports the all-time conversion toggle", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.getAllByText("50.0%").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "All time" }));
    expect(screen.getByText("60.0%")).toBeInTheDocument();
  });

  it("renders the Membership Lead report without Cell Ministry data", () => {
    mockedUseSummary.mockReturnValue(
      result(reportSummaryFor("membership_lead")),
    );
    renderPage();

    expect(screen.getByText("First-timer outcomes")).toBeInTheDocument();
    expect(screen.getByText("Follow-up funnel")).toBeInTheDocument();
    expect(screen.queryByText("Cell-by-cell performance")).toBeNull();
    expect(screen.queryByText("Needs attention")).toBeNull();
  });

  it("shows useful empty states for cells and needs-attention records", () => {
    mockedUseSummary.mockReturnValue(
      result({
        ...reportSummary,
        cell_ministry: {
          ...reportSummary.cell_ministry!,
          cells: [],
          needs_attention: [],
        },
      }),
    );
    renderPage();

    expect(
      screen.getByText("No Cell Groups are available in this reporting scope."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Every At-Risk or Critical member has a recent welfare check-in.",
      ),
    ).toBeInTheDocument();
  });

  it("shows loading and retryable failure states", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mockedUseSummary.mockReturnValue(
      result(undefined, {
        isPending: true,
        isSuccess: false,
      }),
    );
    const { rerender } = renderPage();
    expect(
      screen.getByRole("status", { name: "Loading detailed reports…" }),
    ).toBeInTheDocument();

    mockedUseSummary.mockReturnValue(
      result(undefined, {
        isPending: false,
        isError: true,
        isSuccess: false,
        refetch,
      }),
    );
    rerender(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );
    expect(
      screen.getByText("Detailed reports are unavailable"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledOnce();
  });
});
