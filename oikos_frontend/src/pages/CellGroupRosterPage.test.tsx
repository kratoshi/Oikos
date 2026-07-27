import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UserRole } from "../api/auth";
import type { CellGroup, CellMember } from "../api/cellGroups";
import {
  useCellGroup,
  useCellGroups,
  useCellMembers,
  useCreateCellMember,
  useTransferCellMembers,
  useUpdateCellMemberStatus,
} from "../hooks/useCellGroups";
import { CellGroupRosterPage } from "./CellGroupRosterPage";

const mockedUseAuth = vi.hoisted(() => vi.fn());

vi.mock("../auth/AuthContext", () => ({ useAuth: mockedUseAuth }));
vi.mock("../hooks/useCellGroups", () => ({
  useCellGroup: vi.fn(),
  useCellGroups: vi.fn(),
  useCellMembers: vi.fn(),
  useCreateCellMember: vi.fn(),
  useTransferCellMembers: vi.fn(),
  useUpdateCellMemberStatus: vi.fn(),
}));

const mockedUseCellGroup = vi.mocked(useCellGroup);
const mockedUseCellGroups = vi.mocked(useCellGroups);
const mockedUseCellMembers = vi.mocked(useCellMembers);
const mockedUseCreateMember = vi.mocked(useCreateCellMember);
const mockedUseTransfer = vi.mocked(useTransferCellMembers);
const mockedUseStatus = vi.mocked(useUpdateCellMemberStatus);
const createMutate = vi.fn();
const transferMutate = vi.fn();
const statusMutate = vi.fn();
const refetchGroup = vi.fn();
const refetchRoster = vi.fn();

const group: CellGroup = {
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
  current_member_count: 4,
};

const targetGroup: CellGroup = {
  ...group,
  id: 8,
  name: "Hope Cell",
  current_member_count: 10,
};

function membership(id: number) {
  return {
    id,
    cell_group: group,
    started_at: "2026-07-20T10:00:00Z",
    retention_started_at: "2026-07-20T10:00:00Z",
    is_retained: false,
    retained_at: null,
  };
}

const members: CellMember[] = [
  {
    id: 11,
    name: "Existing Member",
    phone: "08011111111",
    source: "existing_member",
    show_first_timer_badge: false,
    first_timer_reference: null,
    joined_date: "2026-07-20",
    status: "active",
    status_updated_at: "2026-07-20T10:00:00Z",
    current_membership: membership(21),
  },
  {
    id: 12,
    name: "New Visitor",
    phone: "08022222222",
    source: "first_timer",
    show_first_timer_badge: true,
    first_timer_reference: "a6f81731-2288-4e4b-8ab4-ab68bcd9c347",
    joined_date: "2026-07-21",
    status: "at_risk",
    status_updated_at: "2026-07-21T10:00:00Z",
    current_membership: membership(22),
  },
  {
    id: 13,
    name: "Integrated Member",
    phone: "",
    source: "first_timer",
    show_first_timer_badge: false,
    first_timer_reference: "b6f81731-2288-4e4b-8ab4-ab68bcd9c347",
    joined_date: "2026-07-22",
    status: "critical",
    status_updated_at: "2026-07-22T10:00:00Z",
    current_membership: membership(23),
  },
  {
    id: 14,
    name: "Inactive Member",
    phone: "",
    source: "existing_member",
    show_first_timer_badge: false,
    first_timer_reference: null,
    joined_date: "2026-07-23",
    status: "inactive",
    status_updated_at: "2026-07-23T10:00:00Z",
    current_membership: membership(24),
  },
];

function authenticateAs(role: UserRole) {
  mockedUseAuth.mockReturnValue({
    user: {
      id: role === "area_leader" ? 5 : 6,
      username: role,
      email: `${role}@example.org`,
      first_name: "",
      last_name: "",
      role,
    },
  });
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

function mutation(mutate: typeof createMutate) {
  return {
    mutate,
    isPending: false,
    isError: false,
    error: null,
  };
}

function renderPage(path = "/cell-groups/7") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/cell-groups/:cellGroupId" element={<CellGroupRosterPage />} />
        <Route path="/cell-groups" element={<h1>Directory</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("CellGroupRosterPage", () => {
  beforeEach(() => {
    authenticateAs("cell_leader");
    createMutate.mockReset();
    transferMutate.mockReset();
    statusMutate.mockReset();
    refetchGroup.mockReset();
    refetchRoster.mockReset();
    mockedUseCellGroup.mockReturnValue(
      queryResult(group, { refetch: refetchGroup }) as unknown as ReturnType<
        typeof useCellGroup
      >,
    );
    mockedUseCellMembers.mockReturnValue(
      queryResult(members, { refetch: refetchRoster }) as unknown as ReturnType<
        typeof useCellMembers
      >,
    );
    mockedUseCellGroups.mockReturnValue(
      queryResult([group, targetGroup]) as unknown as ReturnType<
        typeof useCellGroups
      >,
    );
    mockedUseCreateMember.mockReturnValue(
      mutation(createMutate) as unknown as ReturnType<typeof useCreateCellMember>,
    );
    mockedUseTransfer.mockReturnValue(
      mutation(transferMutate) as unknown as ReturnType<
        typeof useTransferCellMembers
      >,
    );
    mockedUseStatus.mockReturnValue(
      mutation(statusMutate) as unknown as ReturnType<
        typeof useUpdateCellMemberStatus
      >,
    );
  });

  it("shows every status and only pre-Integration First Timer badges", () => {
    renderPage();

    expect(screen.getByRole("heading", { name: "Grace Cell" })).toBeInTheDocument();
    expect(screen.getByText(/Saturday at 5:00 PM/)).toBeInTheDocument();
    expect(screen.getByText("Capacity 20")).toBeInTheDocument();
    for (const status of ["Active", "At-Risk", "Critical", "Inactive"]) {
      expect(screen.getAllByText(status).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByText("First Timer")).toHaveLength(1);
    expect(screen.getByText("Integrated Member")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reactivate" })).toBeInTheDocument();
    const badgeExpectations = [
      ["Existing Member", "Active", "bg-stone-100"],
      ["New Visitor", "At-Risk", "bg-amber-100"],
      ["Integrated Member", "Critical", "bg-red-100"],
      ["Inactive Member", "Inactive", "bg-stone-200"],
    ];
    for (const [name, status, style] of badgeExpectations) {
      const row = screen.getByText(name).closest("tr");
      expect(row).not.toBeNull();
      expect(within(row!).getByText(status)).toHaveClass(style);
    }
    expect(
      screen.getByRole("link", { name: "Take attendance" }),
    ).toHaveAttribute("href", "/attendance?cell_group=7");
    const existingMemberRow = screen.getByText("Existing Member").closest("tr");
    expect(existingMemberRow).not.toBeNull();
    expect(
      within(existingMemberRow!).getByRole("link", { name: "View care" }),
    ).toHaveAttribute("href", "/members/11");
  });

  it("sorts by care priority and filters the roster by status", async () => {
    const user = userEvent.setup();
    renderPage();

    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell")[0].textContent))
      .toEqual([
        expect.stringContaining("Integrated Member"),
        expect.stringContaining("New Visitor"),
        expect.stringContaining("Existing Member"),
        expect.stringContaining("Inactive Member"),
      ]);
    expect(
      screen.getByText("Sorted by care priority, then alphabetically."),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "At-Risk 1" }),
    );

    expect(screen.getByText("New Visitor")).toBeInTheDocument();
    expect(screen.queryByText("Existing Member")).not.toBeInTheDocument();
    expect(screen.queryByText("Integrated Member")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "At-Risk 1" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("shows a recoverable empty result for a status with no members", async () => {
    const user = userEvent.setup();
    mockedUseCellMembers.mockReturnValue(
      queryResult([members[0]]) as unknown as ReturnType<
        typeof useCellMembers
      >,
    );
    renderPage();

    await user.click(screen.getByRole("button", { name: "Critical 0" }));

    expect(
      screen.getByRole("heading", { name: "No Critical members" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show all members" }));
    expect(screen.getByText("Existing Member")).toBeInTheDocument();
  });

  it("adds an existing member without leaving the roster", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Add member" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Full name"), "  Bea Member  ");
    await user.type(within(dialog).getByLabelText(/Phone/), " 08033333333 ");
    await user.click(within(dialog).getByRole("button", { name: "Add member" }));

    expect(createMutate).toHaveBeenCalledWith(
      { name: "Bea Member", phone: "08033333333" },
      expect.objectContaining({
        onSuccess: expect.any(Function),
        onError: expect.any(Function),
      }),
    );
    createMutate.mock.calls[0][1].onSuccess({
      ...members[0],
      id: 20,
      name: "Bea Member",
    });
    expect(
      await screen.findByText("Bea Member was added to the roster."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("inactivates and reactivates members through the status mutation", async () => {
    const user = userEvent.setup();
    renderPage();
    const existingMemberRow = screen.getByText("Existing Member").closest("tr");
    expect(existingMemberRow).not.toBeNull();
    await user.click(
      within(existingMemberRow!).getByRole("button", {
        name: "Mark inactive",
      }),
    );

    expect(statusMutate).toHaveBeenCalledWith(
      { memberId: 11, status: "inactive" },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    );
    statusMutate.mock.calls[0][1].onSuccess({
      ...members[0],
      status: "inactive",
    });
    expect(
      await screen.findByText("Existing Member is now inactive."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reactivate" }));
    expect(statusMutate).toHaveBeenLastCalledWith(
      { memberId: 14, status: "active" },
      expect.any(Object),
    );
  });

  it("lets an Area Leader confirm a supervised bulk transfer", async () => {
    const user = userEvent.setup();
    authenticateAs("area_leader");
    renderPage();
    await user.click(screen.getByLabelText("Select Existing Member"));
    await user.click(screen.getByLabelText("Select New Visitor"));
    await user.selectOptions(
      screen.getByLabelText("Transfer selected members to"),
      "8",
    );
    await user.click(
      screen.getByRole("button", { name: "Review transfer (2)" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/Hope Cell/)).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole("button", { name: "Confirm transfer" }),
    );

    expect(transferMutate).toHaveBeenCalledWith(
      { targetCellGroupId: 8, memberIds: [11, 12] },
      expect.objectContaining({
        onSuccess: expect.any(Function),
        onError: expect.any(Function),
      }),
    );
    transferMutate.mock.calls[0][1].onSuccess({
      members: [members[0], members[1]],
      transferred_count: 2,
      retention_restarted_references: [
        "a6f81731-2288-4e4b-8ab4-ab68bcd9c347",
      ],
      capacity_warning: "Hope Cell has reached its capacity of 10.",
    });
    expect(
      await screen.findByText(
        "2 members transferred successfully. Retention restarted for 1 first-timer.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Hope Cell has reached its capacity of 10."),
    ).toBeInTheDocument();
  });

  it("does not expose bulk transfer controls to a Cell Leader", () => {
    renderPage();

    expect(
      screen.queryByLabelText("Transfer selected members to"),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Select Existing Member")).not.toBeInTheDocument();
  });

  it("shows loading, retryable error, empty, and invalid-id states", async () => {
    mockedUseCellGroup.mockReturnValue(
      queryResult(undefined, {
        isPending: true,
        isSuccess: false,
      }) as unknown as ReturnType<typeof useCellGroup>,
    );
    const loading = renderPage();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading Cell Group roster",
    );
    loading.unmount();

    mockedUseCellGroup.mockReturnValue(
      queryResult(undefined, {
        isError: true,
        isSuccess: false,
        error: new Error("Network error"),
        refetch: refetchGroup,
      }) as unknown as ReturnType<typeof useCellGroup>,
    );
    const error = renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This roster could not be loaded",
    );
    error.unmount();

    mockedUseCellGroup.mockReturnValue(
      queryResult(group) as unknown as ReturnType<typeof useCellGroup>,
    );
    mockedUseCellMembers.mockReturnValue(
      queryResult([]) as unknown as ReturnType<typeof useCellMembers>,
    );
    const empty = renderPage();
    expect(
      await screen.findByRole("heading", { name: "No members yet" }),
    ).toBeInTheDocument();
    empty.unmount();

    renderPage("/cell-groups/not-a-number");
    expect(
      screen.getByRole("heading", { name: "Invalid Cell Group" }),
    ).toBeInTheDocument();
  });
});
