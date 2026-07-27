import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  AttendanceSnapshot,
  CellGroup,
} from "../api/cellGroups";
import {
  useCellGroupAttendance,
  useCellGroups,
  useSubmitCellGroupAttendance,
} from "../hooks/useCellGroups";
import { AttendancePage } from "./AttendancePage";

vi.mock("../hooks/useCellGroups", () => ({
  useCellGroups: vi.fn(),
  useCellGroupAttendance: vi.fn(),
  useSubmitCellGroupAttendance: vi.fn(),
}));

const mockedUseCellGroups = vi.mocked(useCellGroups);
const mockedUseAttendance = vi.mocked(useCellGroupAttendance);
const mockedUseSubmitAttendance = vi.mocked(useSubmitCellGroupAttendance);
const submitMutate = vi.fn();

const graceCell: CellGroup = {
  id: 7,
  name: "Grace Cell",
  leader: {
    id: 6,
    username: "cell-leader",
    first_name: "Chidi",
    last_name: "Leader",
  },
  area_leader: null,
  meeting_day: "saturday",
  meeting_time: "17:00:00",
  location: "1 Oikos Way",
  capacity: null,
};

const hopeCell: CellGroup = {
  ...graceCell,
  id: 8,
  name: "Hope Cell",
};

function snapshot(
  overrides: Partial<AttendanceSnapshot> = {},
): AttendanceSnapshot {
  return {
    id: null,
    cell_group_id: 7,
    meeting_date: "2026-07-25",
    submitted: false,
    first_submitted_at: null,
    updated_at: null,
    editable_until: null,
    is_editable: true,
    records: [
      {
        membership_id: 21,
        member_id: 11,
        member_name: "Ada Member",
        member_status: "active",
        member_source: "existing_member",
        present: null,
      },
      {
        membership_id: 22,
        member_id: 12,
        member_name: "Bea Visitor",
        member_status: "at_risk",
        member_source: "first_timer",
        present: null,
      },
    ],
    ...overrides,
  };
}

function queryResult<T>(data: T, overrides: Record<string, unknown> = {}) {
  return {
    data,
    isPending: false,
    isError: false,
    isSuccess: true,
    error: null,
    refetch: vi.fn(),
    ...overrides,
  };
}

function LocationProbe() {
  const location = useLocation();
  return <output aria-label="Current location">{location.search}</output>;
}

function renderPage(
  initialEntry = "/attendance?cell_group=7&date=2026-07-25",
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AttendancePage />
      <LocationProbe />
    </MemoryRouter>,
  );
}

describe("AttendancePage", () => {
  beforeEach(() => {
    submitMutate.mockReset();
    mockedUseCellGroups.mockReturnValue(
      queryResult([graceCell, hopeCell]) as unknown as ReturnType<
        typeof useCellGroups
      >,
    );
    mockedUseAttendance.mockReturnValue(
      queryResult(snapshot()) as unknown as ReturnType<
        typeof useCellGroupAttendance
      >,
    );
    mockedUseSubmitAttendance.mockReturnValue({
      mutate: submitMutate,
      isPending: false,
    } as unknown as ReturnType<typeof useSubmitCellGroupAttendance>);
  });

  it("keeps an unsubmitted roster distinct from recorded absences and submits in bulk", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(
      screen.getByText("No submission yet"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Not recorded")).toHaveLength(2);
    expect(screen.queryByText("Absent")).not.toBeInTheDocument();
    expect(
      screen.getByText(/all 2 unmarked members will be recorded absent/i),
    ).toBeInTheDocument();

    await user.click(screen.getByLabelText("Mark Ada Member present"));
    expect(screen.getByText("Present")).toBeInTheDocument();
    expect(screen.getAllByText("Not recorded")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Submit attendance" }));

    expect(submitMutate).toHaveBeenCalledWith(
      {
        meeting_date: "2026-07-25",
        present_member_ids: [11],
      },
      expect.objectContaining({
        onSuccess: expect.any(Function),
        onError: expect.any(Function),
      }),
    );
    submitMutate.mock.calls[0][1].onSuccess({
      ...snapshot(),
      id: 41,
      submitted: true,
    });
    expect(
      await screen.findByText("Attendance was submitted successfully."),
    ).toBeInTheDocument();
  });

  it("restores saved present and absent states and offers correction", async () => {
    const user = userEvent.setup();
    mockedUseAttendance.mockReturnValue(
      queryResult(
        snapshot({
          id: 41,
          submitted: true,
          first_submitted_at: "2026-07-25T18:00:00Z",
          updated_at: "2026-07-25T18:00:00Z",
          editable_until: "2026-08-01T18:00:00Z",
          records: [
            { ...snapshot().records[0], present: true },
            { ...snapshot().records[1], present: false },
          ],
        }),
      ) as unknown as ReturnType<typeof useCellGroupAttendance>,
    );
    renderPage();

    await waitFor(() =>
      expect(screen.getByLabelText("Mark Ada Member present")).toBeChecked(),
    );
    expect(screen.getByLabelText("Mark Bea Visitor present")).not.toBeChecked();
    expect(screen.getByText("Present")).toBeInTheDocument();
    expect(screen.getByText("Absent")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Update attendance" }),
    ).toBeEnabled();
    expect(screen.getByText(/Editable until/)).toBeInTheDocument();

    await user.click(screen.getByLabelText("Mark Ada Member present"));
    expect(screen.queryByText("Present")).not.toBeInTheDocument();
    expect(screen.getAllByText("Absent")).toHaveLength(2);
  });

  it("makes attendance read-only after the seven-day correction window", () => {
    mockedUseAttendance.mockReturnValue(
      queryResult(
        snapshot({
          id: 41,
          submitted: true,
          first_submitted_at: "2026-07-10T18:00:00Z",
          updated_at: "2026-07-10T18:00:00Z",
          editable_until: "2026-07-17T18:00:00Z",
          is_editable: false,
          records: [
            { ...snapshot().records[0], present: true },
            { ...snapshot().records[1], present: false },
          ],
        }),
      ) as unknown as ReturnType<typeof useCellGroupAttendance>,
    );
    renderPage();

    expect(
      screen.getByText(/seven-day correction window has closed/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Mark Ada Member present")).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Update attendance" }),
    ).toBeDisabled();
  });

  it("switches between every scoped cell and persists the selection in the URL", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.selectOptions(screen.getByLabelText("Cell Group"), "8");

    await waitFor(() => {
      expect(screen.getByLabelText("Current location")).toHaveTextContent(
        "cell_group=8",
      );
      expect(mockedUseAttendance).toHaveBeenCalledWith(8, "2026-07-25");
    });
  });

  it("defaults an invalid future URL date to today and prevents future selection", () => {
    renderPage("/attendance?cell_group=7&date=2099-01-01");

    const input = screen.getByLabelText("Meeting date");
    expect(input).not.toHaveValue("2099-01-01");
    expect(input).toHaveAttribute(
      "max",
      (input as HTMLInputElement).value,
    );
    expect(mockedUseAttendance).not.toHaveBeenCalledWith(7, "2099-01-01");
  });
});
