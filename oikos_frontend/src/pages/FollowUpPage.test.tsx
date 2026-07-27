import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  FirstTimerDetail,
  FirstTimerSummary,
  PaginatedFirstTimers,
} from "../api/firstTimers";
import type { UserRole } from "../api/auth";
import type { CellGroup } from "../api/cellGroups";
import type { FirstTimerCellActivity } from "../api/memberCare";
import {
  useAssignFirstTimer,
  useCellGroups,
} from "../hooks/useCellGroups";
import {
  useAddFollowUpNote,
  useFirstTimer,
  useFirstTimers,
  useIntegrateFirstTimer,
  useUpdateFollowUpStage,
} from "../hooks/useFirstTimers";
import { useFirstTimerCellActivity } from "../hooks/useMemberCare";
import { FollowUpPage } from "./FollowUpPage";

const mockedUseAuth = vi.hoisted(() => vi.fn());

vi.mock("../auth/AuthContext", () => ({
  useAuth: mockedUseAuth,
}));
vi.mock("../hooks/useFirstTimers", () => ({
  useFirstTimers: vi.fn(),
  useFirstTimer: vi.fn(),
  useUpdateFollowUpStage: vi.fn(),
  useAddFollowUpNote: vi.fn(),
  useIntegrateFirstTimer: vi.fn(),
}));
vi.mock("../hooks/useCellGroups", () => ({
  useCellGroups: vi.fn(),
  useAssignFirstTimer: vi.fn(),
}));
vi.mock("../hooks/useMemberCare", () => ({
  useFirstTimerCellActivity: vi.fn(),
}));

const mockedUseFirstTimers = vi.mocked(useFirstTimers);
const mockedUseFirstTimer = vi.mocked(useFirstTimer);
const mockedUseStageMutation = vi.mocked(useUpdateFollowUpStage);
const mockedUseNoteMutation = vi.mocked(useAddFollowUpNote);
const mockedUseIntegrateMutation = vi.mocked(useIntegrateFirstTimer);
const mockedUseCellGroups = vi.mocked(useCellGroups);
const mockedUseAssignMutation = vi.mocked(useAssignFirstTimer);
const mockedUseCellActivity = vi.mocked(useFirstTimerCellActivity);
const stageMutate = vi.fn();
const noteMutate = vi.fn();
const integrateMutate = vi.fn();
const assignMutate = vi.fn();
const fetchNextPage = vi.fn();
const refetchList = vi.fn();
const refetchDetail = vi.fn();

const ada: FirstTimerSummary = {
  reference: "a6f81731-2288-4e4b-8ab4-ab68bcd9c347",
  name: "Ada Visitor",
  phone: "08012345678",
  email: "ada@example.org",
  service_date: "2026-07-20",
  follow_up: {
    id: 14,
    stage: "new",
    stage_display: "New",
    stage_changed_at: "2026-07-10T10:00:00Z",
    days_in_stage: 10,
    overdue: true,
    updated_at: "2026-07-20T10:00:00Z",
  },
};

const bea: FirstTimerSummary = {
  reference: "bcf81731-2288-4e4b-8ab4-ab68bcd9c347",
  name: "Bea Visitor",
  phone: "08098765432",
  email: "",
  service_date: "2026-07-21",
  follow_up: {
    id: 15,
    stage: "contacted",
    stage_display: "Contacted",
    stage_changed_at: "2026-07-21T10:00:00Z",
    days_in_stage: 2,
    overdue: false,
    updated_at: "2026-07-21T10:00:00Z",
  },
};

const adaDetail: FirstTimerDetail = {
  ...ada,
  address: "1 Oikos Way",
  how_heard: "A friend",
  invited_by: "Grace",
  created_by: null,
  intake_source: "public_usher",
  created_at: "2026-07-20T10:00:00Z",
  updated_at: "2026-07-20T10:00:00Z",
  follow_up: {
    ...ada.follow_up,
    notes: [
      {
        id: 8,
        body: "Called and welcomed.",
        authored_by: { id: 3, username: "membership-lead" },
        created_at: "2026-07-21T12:00:00Z",
      },
    ],
  },
};

const graceCell: CellGroup = {
  id: 7,
  name: "Grace Cell",
  leader: {
    id: 6,
    username: "cell-leader",
    first_name: "Chidi",
    last_name: "Leader",
  },
  area_leader: {
    id: 5,
    username: "area-leader",
    first_name: "Amara",
    last_name: "Area",
  },
  meeting_day: "saturday",
  meeting_time: "17:00:00",
  location: "1 Oikos Way",
  capacity: 20,
  current_member_count: 12,
};

function authenticateAs(role: UserRole) {
  mockedUseAuth.mockReturnValue({
    user: {
      id: 1,
      username: role,
      email: `${role}@example.org`,
      first_name: "",
      last_name: "",
      role,
    },
    status: "authenticated",
    isAuthenticated: true,
    login: vi.fn(),
    logout: vi.fn(),
  });
}

function page(
  results: FirstTimerSummary[] = [ada, bea],
  overrides: Record<string, unknown> = {},
) {
  const firstPage: PaginatedFirstTimers = {
    count: results.length,
    next: null,
    previous: null,
    results,
  };
  return {
    data: { pages: [firstPage], pageParams: [1] },
    isPending: false,
    isError: false,
    isSuccess: true,
    error: null,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage,
    refetch: refetchList,
    ...overrides,
  } as unknown as ReturnType<typeof useFirstTimers>;
}

function detail(overrides: Record<string, unknown> = {}) {
  return {
    data: adaDetail,
    isPending: false,
    isError: false,
    isSuccess: true,
    error: null,
    refetch: refetchDetail,
    ...overrides,
  } as unknown as ReturnType<typeof useFirstTimer>;
}

function mutation(
  mutate: typeof stageMutate,
  overrides: Record<string, unknown> = {},
) {
  return {
    mutate,
    isPending: false,
    isError: false,
    error: null,
    reset: vi.fn(),
    ...overrides,
  };
}

describe("FollowUpPage", () => {
  beforeEach(() => {
    authenticateAs("membership_lead");
    mockedUseFirstTimers.mockReturnValue(page());
    mockedUseFirstTimer.mockReturnValue(detail());
    mockedUseStageMutation.mockReturnValue(
      mutation(stageMutate) as unknown as ReturnType<
        typeof useUpdateFollowUpStage
      >,
    );
    mockedUseNoteMutation.mockReturnValue(
      mutation(noteMutate) as unknown as ReturnType<typeof useAddFollowUpNote>,
    );
    mockedUseIntegrateMutation.mockReturnValue(
      mutation(integrateMutate) as unknown as ReturnType<
        typeof useIntegrateFirstTimer
      >,
    );
    mockedUseCellGroups.mockReturnValue({
      data: [graceCell],
      isPending: false,
      isError: false,
      isSuccess: true,
    } as unknown as ReturnType<typeof useCellGroups>);
    mockedUseAssignMutation.mockReturnValue(
      mutation(assignMutate) as unknown as ReturnType<
        typeof useAssignFirstTimer
      >,
    );
    mockedUseCellActivity.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: false,
      isSuccess: false,
      error: null,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useFirstTimerCellActivity>);
  });

  it("renders all six pipeline stages and groups cards correctly", () => {
    render(<FollowUpPage />);

    expect(
      screen.getByRole("heading", { name: "Follow-up pipeline" }),
    ).toBeInTheDocument();
    for (const stage of [
      "New",
      "Contacted",
      "Visited/Called",
      "Assigned",
      "Integrated",
      "Inactive/Lost",
    ]) {
      expect(screen.getByRole("tab", { name: new RegExp(stage) })).toBeInTheDocument();
    }
    expect(
      within(screen.getByTestId("stage-column-new")).getByText("Ada Visitor"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("stage-column-contacted")).getByText("Bea Visitor"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Overdue").length).toBeGreaterThan(0);
  });

  it("switches the readable mobile column using stage tabs", async () => {
    const user = userEvent.setup();
    render(<FollowUpPage />);

    await user.click(screen.getByRole("tab", { name: /Contacted/ }));

    expect(
      within(screen.getByTestId("mobile-stage-column")).getByText("Bea Visitor"),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Contacted/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("applies and clears backend filters", async () => {
    const user = userEvent.setup();
    render(<FollowUpPage />);

    await user.type(screen.getByLabelText("Service date from"), "2026-07-01");
    await user.type(screen.getByLabelText("Service date to"), "2026-07-31");
    await user.selectOptions(screen.getByLabelText("Follow-up status"), "overdue");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));

    expect(mockedUseFirstTimers).toHaveBeenLastCalledWith({
      serviceDateFrom: "2026-07-01",
      serviceDateTo: "2026-07-31",
      overdue: true,
      cellGroupId: undefined,
    });

    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(mockedUseFirstTimers).toHaveBeenLastCalledWith({});
  });

  it("filters the pipeline by current Cell Group", async () => {
    const user = userEvent.setup();
    render(<FollowUpPage />);

    await user.selectOptions(screen.getByLabelText("Cell Group"), "7");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));

    expect(mockedUseFirstTimers).toHaveBeenLastCalledWith({
      serviceDateFrom: undefined,
      serviceDateTo: undefined,
      overdue: undefined,
      cellGroupId: 7,
    });
  });

  it("loads another page when more records are available", async () => {
    const user = userEvent.setup();
    mockedUseFirstTimers.mockReturnValue(
      page([ada, bea], { hasNextPage: true }),
    );
    render(<FollowUpPage />);

    await user.click(
      screen.getByRole("button", { name: "Load more first-timers" }),
    );

    expect(fetchNextPage).toHaveBeenCalledOnce();
  });

  it("opens complete first-timer details and the existing notes timeline", async () => {
    const user = userEvent.setup();
    render(<FollowUpPage />);

    await user.click(
      screen.getAllByRole("button", {
        name: "View follow-up details for Ada Visitor",
      })[0],
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("1 Oikos Way")).toBeInTheDocument();
    expect(screen.getByText("Called and welcomed.")).toBeInTheDocument();
    expect(screen.getByText(/membership-lead/)).toBeInTheDocument();
    expect(mockedUseFirstTimer).toHaveBeenLastCalledWith(ada.reference);
  });

  it("allows management to move ordinary stages but disables relationship stages", async () => {
    const user = userEvent.setup();
    render(<FollowUpPage />);
    await user.click(
      screen.getAllByRole("button", {
        name: "View follow-up details for Ada Visitor",
      })[0],
    );

    await user.selectOptions(screen.getByLabelText("Move to stage"), "contacted");

    expect(stageMutate).toHaveBeenCalledWith({
      followUpId: 14,
      reference: ada.reference,
      stage: "contacted",
    });
    expect(
      screen.getByRole("option", { name: /Assigned — use Cell Group flow/ }),
    ).toBeDisabled();
    expect(
      screen.getByRole("option", { name: /Integrated — use Cell Group flow/ }),
    ).toBeDisabled();
  });

  it("gives Call Centre Members pipeline stage and note controls", async () => {
    const user = userEvent.setup();
    authenticateAs("call_centre_member");
    render(<FollowUpPage />);
    await user.click(
      screen.getAllByRole("button", {
        name: "View follow-up details for Ada Visitor",
      })[0],
    );

    expect(screen.getByLabelText("Move to stage")).toBeInTheDocument();
    expect(screen.getByLabelText("Add a note")).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: /Integrated — use Cell Group flow/ }),
    ).toBeDisabled();
    expect(screen.getByLabelText("Assign to Cell Group")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Mark Integrated" }),
    ).not.toBeInTheDocument();
  });

  it("assigns a first-timer and shows capacity and retention feedback", async () => {
    const user = userEvent.setup();
    authenticateAs("call_centre_member");
    render(<FollowUpPage />);
    await user.click(
      screen.getAllByRole("button", {
        name: "View follow-up details for Ada Visitor",
      })[0],
    );
    await user.selectOptions(screen.getByLabelText("Assign to Cell Group"), "7");
    await user.click(screen.getByRole("button", { name: "Review assignment" }));
    await user.click(screen.getByRole("button", { name: "Confirm assignment" }));

    expect(assignMutate).toHaveBeenCalledWith(
      {
        cellGroupId: 7,
        firstTimerReference: ada.reference,
      },
      expect.objectContaining({
        onSuccess: expect.any(Function),
        onError: expect.any(Function),
      }),
    );
    const callbacks = assignMutate.mock.calls[0][1];
    callbacks.onSuccess({
      member: {},
      assigned: true,
      reassigned: true,
      retention_restarted: true,
      capacity_warning: "Grace Cell has reached its capacity of 20.",
    });
    expect(
      await screen.findByText(
        "Reassignment completed. The retention sequence restarted.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Grace Cell has reached its capacity of 20."),
    ).toBeInTheDocument();
  });

  it("allows only Integration roles to confirm Integration", async () => {
    const user = userEvent.setup();
    mockedUseFirstTimer.mockReturnValue(
      detail({
        data: {
          ...adaDetail,
          cell_group: graceCell,
          follow_up: {
            ...adaDetail.follow_up,
            stage: "assigned",
            stage_display: "Assigned",
          },
        },
      }),
    );
    render(<FollowUpPage />);
    await user.click(
      screen.getAllByRole("button", {
        name: "View follow-up details for Ada Visitor",
      })[0],
    );
    await user.click(screen.getByRole("button", { name: "Mark Integrated" }));
    await user.click(screen.getByRole("button", { name: "Confirm Integration" }));

    expect(integrateMutate).toHaveBeenCalledWith(
      ada.reference,
      expect.objectContaining({
        onSuccess: expect.any(Function),
        onError: expect.any(Function),
      }),
    );
  });

  it("shows Membership Leads a capped read-only first-timer cell timeline", async () => {
    const user = userEvent.setup();
    mockedUseFirstTimer.mockReturnValue(
      detail({
        data: {
          ...adaDetail,
          cell_group: graceCell,
          follow_up: {
            ...adaDetail.follow_up,
            stage: "assigned",
            stage_display: "Assigned",
          },
        },
      }),
    );
    mockedUseCellActivity.mockReturnValue({
      data: {
        first_timer_reference: ada.reference,
        member: {
          id: 11,
          name: "Ada Visitor",
          phone: ada.phone,
          source: "first_timer",
        },
        current_cell: graceCell,
        current_status: "at_risk",
        is_retained: false,
        retained_at: null,
        limited_to_first_four_meetings: true,
        window_closed: true,
        attendance: [
          {
            id: 31,
            membership_id: 21,
            cell_group: graceCell,
            meeting_date: "2026-07-20",
            meeting_at: "2026-07-20T17:00:00Z",
            present: false,
          },
        ],
        status_transitions: [],
        check_ins: [],
      } satisfies FirstTimerCellActivity,
      isPending: false,
      isError: false,
      isSuccess: true,
      error: null,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useFirstTimerCellActivity>);
    render(<FollowUpPage />);

    await user.click(
      screen.getAllByRole("button", {
        name: "View follow-up details for Ada Visitor",
      })[0],
    );

    expect(
      screen.getByRole("heading", { name: "Attendance and welfare" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/capped at the first four submitted meetings/))
      .toBeInTheDocument();
    expect(screen.getAllByText("Absent").length).toBeGreaterThan(0);
    expect(
      screen.queryByRole("link", {
        name: /Open full member care profile/,
      }),
    ).not.toBeInTheDocument();
    expect(mockedUseCellActivity).toHaveBeenLastCalledWith(
      ada.reference,
      true,
    );
  });

  it("adds a trimmed follow-up note from the detail panel", async () => {
    const user = userEvent.setup();
    render(<FollowUpPage />);
    await user.click(
      screen.getAllByRole("button", {
        name: "View follow-up details for Ada Visitor",
      })[0],
    );
    await user.type(screen.getByLabelText("Add a note"), "  Invited to cell.  ");
    await user.click(screen.getByRole("button", { name: "Add note" }));

    expect(noteMutate).toHaveBeenCalledWith(
      {
        followUpId: 14,
        reference: ada.reference,
        body: "Invited to cell.",
      },
      expect.objectContaining({
        onSuccess: expect.any(Function),
        onError: expect.any(Function),
      }),
    );
  });

  it("keeps leader stage movement read-only while retaining scoped note controls", async () => {
    const user = userEvent.setup();
    authenticateAs("area_leader");
    render(<FollowUpPage />);
    await user.click(
      screen.getAllByRole("button", {
        name: "View follow-up details for Ada Visitor",
      })[0],
    );

    expect(screen.queryByLabelText("Move to stage")).not.toBeInTheDocument();
    expect(
      screen.getByText(/stage changes are managed by the Membership Team/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Add a note")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Assign to Cell Group/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Mark Integrated" }),
    ).not.toBeInTheDocument();
  });

  it("shows the assignment-aware empty state for leaders", () => {
    authenticateAs("cell_leader");
    mockedUseFirstTimers.mockReturnValue(page([]));

    render(<FollowUpPage />);

    expect(
      screen.getByRole("heading", {
        name: "No first-timers are assigned to your cells yet",
      }),
    ).toBeInTheDocument();
  });

  it("shows loading and retryable error states", async () => {
    const loadingRender = render(<FollowUpPage />);
    mockedUseFirstTimers.mockReturnValue(
      page([], {
        data: undefined,
        isPending: true,
        isSuccess: false,
      }),
    );
    loadingRender.rerender(<FollowUpPage />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading follow-up pipeline",
    );
    loadingRender.unmount();

    const user = userEvent.setup();
    mockedUseFirstTimers.mockReturnValue(
      page([], {
        data: undefined,
        isError: true,
        isSuccess: false,
      }),
    );
    render(<FollowUpPage />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Check your connection",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetchList).toHaveBeenCalledOnce();
  });
});
