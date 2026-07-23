import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  FirstTimerDetail,
  FirstTimerSummary,
  PaginatedFirstTimers,
} from "../api/firstTimers";
import type { UserRole } from "../api/auth";
import {
  useAddFollowUpNote,
  useFirstTimer,
  useFirstTimers,
  useUpdateFollowUpStage,
} from "../hooks/useFirstTimers";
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
}));

const mockedUseFirstTimers = vi.mocked(useFirstTimers);
const mockedUseFirstTimer = vi.mocked(useFirstTimer);
const mockedUseStageMutation = vi.mocked(useUpdateFollowUpStage);
const mockedUseNoteMutation = vi.mocked(useAddFollowUpNote);
const stageMutate = vi.fn();
const noteMutate = vi.fn();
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
    });

    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(mockedUseFirstTimers).toHaveBeenLastCalledWith({});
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
