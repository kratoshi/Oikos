import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { MemberActivity } from "../api/memberCare";
import {
  useCreateCareCheckIn,
  useDeleteCareCheckIn,
  useMemberActivity,
  useUpdateCareCheckIn,
} from "../hooks/useMemberCare";
import { MemberCarePage } from "./MemberCarePage";

vi.mock("../hooks/useMemberCare", () => ({
  useMemberActivity: vi.fn(),
  useCreateCareCheckIn: vi.fn(),
  useUpdateCareCheckIn: vi.fn(),
  useDeleteCareCheckIn: vi.fn(),
}));

const mockedUseActivity = vi.mocked(useMemberActivity);
const mockedUseCreate = vi.mocked(useCreateCareCheckIn);
const mockedUseUpdate = vi.mocked(useUpdateCareCheckIn);
const mockedUseDelete = vi.mocked(useDeleteCareCheckIn);
const createMutate = vi.fn();
const updateMutate = vi.fn();
const deleteMutate = vi.fn();

const group = {
  id: 7,
  name: "Grace Cell",
  leader: {
    id: 6,
    username: "cell-leader",
    first_name: "Chidi",
    last_name: "Leader",
  },
  area_leader: null,
  meeting_day: "saturday" as const,
  meeting_time: "17:00:00",
  location: "1 Oikos Way",
  capacity: null,
};

const formerGroup = {
  ...group,
  id: 8,
  name: "Hope Cell",
};

const activity: MemberActivity = {
  member: {
    id: 11,
    name: "Ada Member",
    phone: "08011111111",
    source: "first_timer",
  },
  current_membership: {
    id: 21,
    cell_group: group,
    started_at: "2026-07-01T10:00:00Z",
    retention_started_at: "2026-07-01T10:00:00Z",
    is_retained: false,
    retained_at: null,
  },
  current_status: "at_risk",
  is_retained: false,
  retained_at: null,
  attendance: [
    {
      id: 31,
      membership_id: 21,
      cell_group: formerGroup,
      meeting_date: "2026-07-20",
      meeting_at: "2026-07-20T17:00:00Z",
      present: false,
    },
  ],
  status_transitions: [
    {
      id: 32,
      old_status: "active",
      new_status: "at_risk",
      source: "attendance",
      changed_at: "2026-07-20T18:00:00Z",
      changed_by: null,
      cell_group: group,
    },
  ],
  check_ins: [
    {
      id: 41,
      membership_id: 21,
      cell_group: group,
      checked_in_by: group.leader,
      check_in_date: "2026-07-21",
      notes: "Called and prayed together.",
      member_status_at_time: "at_risk",
      created_at: "2026-07-21T10:00:00Z",
      updated_at: "2026-07-21T10:00:00Z",
      can_edit: true,
      can_delete: true,
    },
  ],
};

function queryResult(
  data: MemberActivity | undefined,
  overrides: Record<string, unknown> = {},
) {
  return {
    data,
    isPending: false,
    isError: false,
    isSuccess: Boolean(data),
    error: null,
    refetch: vi.fn(),
    ...overrides,
  };
}

function mutation(mutate: typeof createMutate) {
  return {
    mutate,
    isPending: false,
    isError: false,
    error: null,
  };
}

function renderPage(path = "/members/11") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/members/:memberId" element={<MemberCarePage />} />
        <Route path="/cell-groups/:cellGroupId" element={<h1>Roster</h1>} />
        <Route path="/cell-groups" element={<h1>Cell Groups</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("MemberCarePage", () => {
  beforeEach(() => {
    createMutate.mockReset();
    updateMutate.mockReset();
    deleteMutate.mockReset();
    mockedUseActivity.mockReturnValue(
      queryResult(activity) as unknown as ReturnType<typeof useMemberActivity>,
    );
    mockedUseCreate.mockReturnValue(
      mutation(createMutate) as unknown as ReturnType<
        typeof useCreateCareCheckIn
      >,
    );
    mockedUseUpdate.mockReturnValue(
      mutation(updateMutate) as unknown as ReturnType<
        typeof useUpdateCareCheckIn
      >,
    );
    mockedUseDelete.mockReturnValue(
      mutation(deleteMutate) as unknown as ReturnType<
        typeof useDeleteCareCheckIn
      >,
    );
  });

  it("shows status, retention, and the combined transfer-aware timeline", () => {
    renderPage();

    expect(
      screen.getByRole("heading", { name: "Ada Member" }),
    ).toBeInTheDocument();
    expect(screen.getByText("At-Risk")).toBeInTheDocument();
    expect(screen.getByText("Retention in progress")).toBeInTheDocument();
    const timeline = screen.getByRole("list", {
      name: "Member activity timeline",
    });
    expect(within(timeline).getAllByText("Absent")).toHaveLength(2);
    expect(within(timeline).getByText("Active → At-Risk")).toBeInTheDocument();
    expect(
      within(timeline).getByText("Called and prayed together."),
    ).toBeInTheDocument();
    expect(within(timeline).getByText(/Hope Cell/)).toBeInTheDocument();
    const timelineItems = within(timeline).getAllByRole("listitem");
    expect(timelineItems[0]).toHaveTextContent("Welfare check-in");
    expect(timelineItems[1]).toHaveTextContent("Status change");
    expect(timelineItems[2]).toHaveTextContent("Attendance");
    expect(screen.getByText(/Earlier Cell Group activity remains visible/))
      .toBeInTheDocument();
  });

  it("logs a trimmed welfare check-in using today by default", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Log check-in" }));
    const dialog = screen.getByRole("dialog");
    const dateInput = within(dialog).getByLabelText("Check-in date");
    expect(dateInput).toHaveValue((dateInput as HTMLInputElement).max);
    await user.type(
      within(dialog).getByLabelText("Welfare notes"),
      "  Member requested another call.  ",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Log check-in" }),
    );

    expect(createMutate).toHaveBeenCalledWith(
      {
        check_in_date: (dateInput as HTMLInputElement).value,
        notes: "Member requested another call.",
      },
      expect.objectContaining({
        onSuccess: expect.any(Function),
        onError: expect.any(Function),
      }),
    );
    createMutate.mock.calls[0][1].onSuccess();
    expect(
      await screen.findByText("The welfare check-in was logged."),
    ).toBeInTheDocument();
  });

  it("rejects a future check-in date before calling the API", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Log check-in" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Check-in date"), {
      target: { value: "2099-01-01" },
    });
    await user.type(
      within(dialog).getByLabelText("Welfare notes"),
      "Future care note",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Log check-in" }),
    );

    expect(
      within(dialog).getByRole("alert"),
    ).toHaveTextContent("cannot be in the future");
    expect(createMutate).not.toHaveBeenCalled();
  });

  it("exposes edit and confirmed Admin deletion only from API capability flags", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Edit" }));
    const editDialog = screen.getByRole("dialog");
    const notes = within(editDialog).getByLabelText("Welfare notes");
    await user.clear(notes);
    await user.type(notes, "Updated pastoral care.");
    await user.click(
      within(editDialog).getByRole("button", { name: "Save changes" }),
    );
    expect(updateMutate).toHaveBeenCalledWith(
      expect.objectContaining({
        checkInId: 41,
        notes: "Updated pastoral care.",
      }),
      expect.any(Object),
    );
    updateMutate.mock.calls[0][1].onSuccess();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    const deleteDialog = screen.getByRole("dialog");
    expect(
      within(deleteDialog).getByText(/retained in the audit trail/),
    ).toBeInTheDocument();
    await user.click(
      within(deleteDialog).getByRole("button", {
        name: "Delete check-in",
      }),
    );
    expect(deleteMutate).toHaveBeenCalledWith(
      41,
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    );
  });

  it("keeps historical check-ins read-only when capability flags are false", () => {
    mockedUseActivity.mockReturnValue(
      queryResult({
        ...activity,
        check_ins: [
          {
            ...activity.check_ins[0],
            can_edit: false,
            can_delete: false,
          },
        ],
      }) as unknown as ReturnType<typeof useMemberActivity>,
    );
    renderPage();

    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Delete" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Called and prayed together.")).toBeInTheDocument();
  });

  it("shows invalid, loading, and retryable error states", async () => {
    const invalid = renderPage("/members/not-a-number");
    expect(
      screen.getByRole("heading", { name: "Invalid member" }),
    ).toBeInTheDocument();
    invalid.unmount();

    mockedUseActivity.mockReturnValue(
      queryResult(undefined, {
        isPending: true,
        isSuccess: false,
      }) as unknown as ReturnType<typeof useMemberActivity>,
    );
    const loading = renderPage();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading member care profile",
    );
    loading.unmount();

    const refetch = vi.fn();
    mockedUseActivity.mockReturnValue(
      queryResult(undefined, {
        isError: true,
        isSuccess: false,
        error: new Error("Network"),
        refetch,
      }) as unknown as ReturnType<typeof useMemberActivity>,
    );
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "care history could not be loaded",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledOnce();
  });
});
