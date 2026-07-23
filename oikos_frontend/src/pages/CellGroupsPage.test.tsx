import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PropsWithChildren } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CurrentUser, UserRole } from "../api/auth";
import {
  assignCellGroupAreaLeader,
  assignCellGroupLeader,
  createCellGroup,
  listCellGroups,
  listLeadershipOptions,
  type CellGroup,
  type LeadershipOption,
} from "../api/cellGroups";
import { CellGroupsPage } from "./CellGroupsPage";

const mockedUseAuth = vi.hoisted(() => vi.fn());

vi.mock("../auth/AuthContext", () => ({ useAuth: mockedUseAuth }));
vi.mock("../api/cellGroups", async (importOriginal) => {
  const original = await importOriginal<typeof import("../api/cellGroups")>();
  return {
    ...original,
    assignCellGroupAreaLeader: vi.fn(),
    assignCellGroupLeader: vi.fn(),
    listCellGroups: vi.fn(),
    listLeadershipOptions: vi.fn(),
    createCellGroup: vi.fn(),
  };
});

const mockedList = vi.mocked(listCellGroups);
const mockedOptions = vi.mocked(listLeadershipOptions);
const mockedCreate = vi.mocked(createCellGroup);
const mockedAssignLeader = vi.mocked(assignCellGroupLeader);
const mockedAssignAreaLeader = vi.mocked(assignCellGroupAreaLeader);

const areaLeader: LeadershipOption = {
  id: 5,
  username: "amara-area",
  first_name: "Amara",
  last_name: "Area",
  role: "area_leader",
};
const otherAreaLeader: LeadershipOption = {
  id: 7,
  username: "other-area",
  first_name: "Other",
  last_name: "Area",
  role: "area_leader",
};
const cellLeader: LeadershipOption = {
  id: 6,
  username: "chidi-cell",
  first_name: "Chidi",
  last_name: "Leader",
  role: "cell_leader",
};
const replacementCellLeader: LeadershipOption = {
  id: 8,
  username: "ngozi-cell",
  first_name: "Ngozi",
  last_name: "Leader",
  role: "cell_leader",
};

const graceCell: CellGroup = {
  id: 10,
  name: "Grace Cell",
  leader: cellLeader,
  area_leader: areaLeader,
  meeting_day: "saturday",
  meeting_time: "17:30:00",
  location: "1 Oikos Way",
  capacity: 20,
  current_member_count: 12,
  created_at: "2026-07-20T10:00:00Z",
  updated_at: "2026-07-20T10:00:00Z",
};

const userIds: Record<UserRole, number> = {
  admin: 1,
  coordinator: 2,
  membership_lead: 3,
  call_centre_member: 4,
  area_leader: 5,
  cell_leader: 6,
};

function currentUser(role: UserRole): CurrentUser {
  return {
    id: userIds[role],
    username: role,
    email: `${role}@example.org`,
    first_name: role === "area_leader" ? "Amara" : "",
    last_name: role === "area_leader" ? "Area" : "",
    role,
  };
}

function authenticateAs(role: UserRole) {
  mockedUseAuth.mockReturnValue({ user: currentUser(role) });
}

function wrapper({ children }: PropsWithChildren) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}

function renderPage() {
  return render(<CellGroupsPage />, { wrapper });
}

function axiosFailure(data: Record<string, unknown>) {
  return { isAxiosError: true, response: { status: 400, data } };
}

describe("CellGroupsPage", () => {
  beforeEach(() => {
    authenticateAs("admin");
    mockedList.mockReset();
    mockedOptions.mockReset();
    mockedCreate.mockReset();
    mockedAssignLeader.mockReset();
    mockedAssignAreaLeader.mockReset();
    mockedList.mockResolvedValue([graceCell]);
    mockedOptions.mockResolvedValue([
      areaLeader,
      otherAreaLeader,
      cellLeader,
      replacementCellLeader,
    ]);
  });

  it("renders the complete Cell Group directory information", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Grace Cell" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Saturday at 5:30 PM")).toBeInTheDocument();
    expect(screen.getByText("1 Oikos Way")).toBeInTheDocument();
    expect(screen.getByText("Chidi Leader")).toBeInTheDocument();
    expect(screen.getByText("Amara Area")).toBeInTheDocument();
    expect(screen.getByLabelText("12 current members")).toBeInTheDocument();
    expect(screen.getByText("12 of 20 capacity")).toBeInTheDocument();
  });

  it.each(["membership_lead", "call_centre_member"] satisfies UserRole[])(
    "gives a %s the assignment-safe read-only directory",
    async (role) => {
      authenticateAs(role);
      const basicCell = { ...graceCell };
      delete basicCell.current_member_count;
      mockedList.mockResolvedValue([basicCell]);

      renderPage();

      await screen.findByRole("heading", { name: "Grace Cell" });
      expect(screen.getByText(/This is an assignment directory/)).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Create Cell Group" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByLabelText("12 current members")).not.toBeInTheDocument();
      expect(mockedOptions).not.toHaveBeenCalled();
    },
  );

  it("marks a Cell Leader's led cells", async () => {
    authenticateAs("cell_leader");
    renderPage();

    expect(await screen.findByText("You lead this cell")).toBeInTheDocument();
    expect(screen.queryByText("Area oversight")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Create Cell Group" }),
    ).not.toBeInTheDocument();
  });

  it("marks Area Leader oversight separately from personal Cell leadership", async () => {
    authenticateAs("area_leader");
    mockedList.mockResolvedValue([
      graceCell,
      {
        ...graceCell,
        id: 11,
        name: "Area-Led Cell",
        leader: areaLeader,
      },
    ]);
    renderPage();

    expect((await screen.findAllByText("Area oversight")).length).toBe(2);
    expect(screen.getByText("You lead this cell")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Create Cell Group" }),
    ).toBeInTheDocument();
  });

  it("gives both Admins and Coordinators Cell Group creation access", async () => {
    const firstRender = renderPage();
    expect(
      await screen.findByRole("button", { name: "Create Cell Group" }),
    ).toBeInTheDocument();
    firstRender.unmount();

    authenticateAs("coordinator");
    renderPage();
    expect(
      await screen.findByRole("button", { name: "Create Cell Group" }),
    ).toBeInTheDocument();
  });

  it("shows loading, retryable error, and empty states", async () => {
    mockedList.mockReturnValue(new Promise(() => undefined));
    const loading = renderPage();
    expect(screen.getByLabelText("Loading Cell Groups")).toBeInTheDocument();
    loading.unmount();

    mockedList.mockRejectedValue(new Error("Network error"));
    const error = renderPage();
    expect(
      await screen.findByRole("heading", {
        name: "Cell Groups could not be loaded",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    error.unmount();

    mockedList.mockResolvedValue([]);
    renderPage();
    expect(
      await screen.findByRole("heading", {
        name: "No Cell Groups in your scope",
      }),
    ).toBeInTheDocument();
  });

  it("creates a Cell Group as an Admin and updates the directory immediately", async () => {
    const interaction = userEvent.setup();
    const created: CellGroup = {
      ...graceCell,
      id: 20,
      name: "Hope Cell",
      meeting_day: "friday",
      meeting_time: "18:30",
      location: "2 Community Road",
      capacity: 25,
      current_member_count: 0,
    };
    mockedCreate.mockResolvedValue(created);
    renderPage();
    await screen.findByRole("heading", { name: "Grace Cell" });

    await interaction.click(
      screen.getByRole("button", { name: "Create Cell Group" }),
    );
    const dialog = screen.getByRole("dialog");
    await interaction.type(
      within(dialog).getByLabelText("Cell Group name"),
      "Hope Cell",
    );
    await interaction.selectOptions(
      within(dialog).getByLabelText("Area Leader"),
      String(areaLeader.id),
    );
    await interaction.selectOptions(
      within(dialog).getByLabelText("Cell Leader"),
      String(cellLeader.id),
    );
    await interaction.selectOptions(
      within(dialog).getByLabelText("Meeting day"),
      "friday",
    );
    await interaction.type(
      within(dialog).getByLabelText("Meeting time"),
      "18:30",
    );
    await interaction.type(
      within(dialog).getByLabelText("Meeting location"),
      "2 Community Road",
    );
    await interaction.type(
      within(dialog).getByLabelText(/Capacity/),
      "25",
    );
    await interaction.click(
      within(dialog).getByRole("button", { name: "Create Cell Group" }),
    );

    expect(mockedCreate.mock.calls[0][0]).toEqual({
      name: "Hope Cell",
      leader_id: cellLeader.id,
      area_leader_id: areaLeader.id,
      meeting_day: "friday",
      meeting_time: "18:30",
      location: "2 Community Road",
      capacity: 25,
    });
    expect(
      await screen.findByText("Hope Cell was created successfully."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Hope Cell" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("creates under the signed-in Area Leader without sending another area", async () => {
    const interaction = userEvent.setup();
    authenticateAs("area_leader");
    mockedOptions.mockResolvedValue([areaLeader, cellLeader]);
    mockedCreate.mockResolvedValue({
      ...graceCell,
      id: 21,
      name: "New Area Cell",
      current_member_count: 0,
    });
    renderPage();
    await screen.findByRole("heading", { name: "Grace Cell" });

    await interaction.click(
      screen.getByRole("button", { name: "Create Cell Group" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Amara Area — your area")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Area Leader")).not.toBeInTheDocument();
    expect(
      within(within(dialog).getByLabelText("Cell Leader")).getByText(
        "Amara Area (supervising Area Leader)",
      ),
    ).toBeInTheDocument();
    await interaction.type(
      within(dialog).getByLabelText("Cell Group name"),
      "New Area Cell",
    );
    await interaction.selectOptions(
      within(dialog).getByLabelText("Cell Leader"),
      String(cellLeader.id),
    );
    await interaction.type(
      within(dialog).getByLabelText("Meeting time"),
      "17:00",
    );
    await interaction.type(
      within(dialog).getByLabelText("Meeting location"),
      "Area Meeting House",
    );
    await interaction.click(
      within(dialog).getByRole("button", { name: "Create Cell Group" }),
    );

    expect(mockedCreate.mock.calls[0][0]).toEqual({
      name: "New Area Cell",
      leader_id: cellLeader.id,
      meeting_day: "saturday",
      meeting_time: "17:00",
      location: "Area Meeting House",
      capacity: null,
    });
  });

  it("does not submit without the required Cell Leader", async () => {
    const interaction = userEvent.setup();
    renderPage();
    await screen.findByRole("heading", { name: "Grace Cell" });
    await interaction.click(
      screen.getByRole("button", { name: "Create Cell Group" }),
    );
    const dialog = screen.getByRole("dialog");
    await interaction.type(
      within(dialog).getByLabelText("Cell Group name"),
      "Leaderless Cell",
    );
    await interaction.type(
      within(dialog).getByLabelText("Meeting time"),
      "17:00",
    );
    await interaction.type(
      within(dialog).getByLabelText("Meeting location"),
      "Somewhere",
    );
    await interaction.click(
      within(dialog).getByRole("button", { name: "Create Cell Group" }),
    );

    expect(mockedCreate).not.toHaveBeenCalled();
    expect(within(dialog).getByLabelText("Cell Leader")).toBeInvalid();
  });

  it("offers only Cell Leaders and the selected supervising Area Leader", async () => {
    const interaction = userEvent.setup();
    renderPage();
    await screen.findByRole("heading", { name: "Grace Cell" });
    await interaction.click(
      screen.getByRole("button", { name: "Create Cell Group" }),
    );
    const dialog = screen.getByRole("dialog");
    const leaderSelect = within(dialog).getByLabelText("Cell Leader");

    expect(within(leaderSelect).getByText("Chidi Leader")).toBeInTheDocument();
    expect(within(leaderSelect).queryByText(/Amara Area/)).not.toBeInTheDocument();
    expect(within(leaderSelect).queryByText(/Other Area/)).not.toBeInTheDocument();

    await interaction.selectOptions(
      within(dialog).getByLabelText("Area Leader"),
      String(areaLeader.id),
    );
    expect(
      within(leaderSelect).getByText("Amara Area (supervising Area Leader)"),
    ).toBeInTheDocument();
    expect(within(leaderSelect).queryByText(/Other Area/)).not.toBeInTheDocument();
  });

  it("keeps the form open and displays backend validation errors", async () => {
    const interaction = userEvent.setup();
    mockedCreate.mockRejectedValue(
      axiosFailure({ name: ["A Cell Group with this name already exists."] }),
    );
    renderPage();
    await screen.findByRole("heading", { name: "Grace Cell" });
    await interaction.click(
      screen.getByRole("button", { name: "Create Cell Group" }),
    );
    const dialog = screen.getByRole("dialog");
    await interaction.type(
      within(dialog).getByLabelText("Cell Group name"),
      "Grace Cell",
    );
    await interaction.selectOptions(
      within(dialog).getByLabelText("Cell Leader"),
      String(cellLeader.id),
    );
    await interaction.type(
      within(dialog).getByLabelText("Meeting time"),
      "17:00",
    );
    await interaction.type(
      within(dialog).getByLabelText("Meeting location"),
      "Somewhere",
    );
    await interaction.click(
      within(dialog).getByRole("button", { name: "Create Cell Group" }),
    );

    expect(
      await within(dialog).findByText(
        "A Cell Group with this name already exists.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("shows a retry action when leadership choices fail", async () => {
    const interaction = userEvent.setup();
    mockedOptions.mockRejectedValue(new Error("Network error"));
    renderPage();
    await screen.findByRole("heading", { name: "Grace Cell" });
    await interaction.click(
      screen.getByRole("button", { name: "Create Cell Group" }),
    );

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("Leadership choices could not be loaded."),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("lets an Admin confirm a Cell Leader reassignment and updates the card immediately", async () => {
    const interaction = userEvent.setup();
    mockedAssignLeader.mockResolvedValue({
      ...graceCell,
      leader: replacementCellLeader,
    });
    renderPage();
    await screen.findByRole("heading", { name: "Grace Cell" });

    await interaction.click(
      screen.getByRole("button", {
        name: "Manage leadership for Grace Cell",
      }),
    );
    const dialog = screen.getByRole("dialog");
    const leaderPicker = within(dialog).getByLabelText("New Cell Leader");
    expect(within(leaderPicker).getByText("Ngozi Leader")).toBeInTheDocument();
    expect(
      within(leaderPicker).getByText(
        "Amara Area (supervising Area Leader)",
      ),
    ).toBeInTheDocument();
    expect(within(leaderPicker).queryByText("Other Area")).not.toBeInTheDocument();

    await interaction.selectOptions(
      leaderPicker,
      String(replacementCellLeader.id),
    );
    await interaction.click(
      within(dialog).getByRole("button", {
        name: "Review Cell Leader change",
      }),
    );
    expect(
      within(dialog).getByText(/Assign Ngozi Leader as Cell Leader/),
    ).toBeInTheDocument();
    await interaction.click(
      within(dialog).getByRole("button", { name: "Confirm reassignment" }),
    );

    expect(mockedAssignLeader).toHaveBeenCalledWith(
      graceCell.id,
      replacementCellLeader.id,
    );
    expect(
      await screen.findByText(
        "Grace Cell's Cell Leader is now Ngozi Leader.",
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Ngozi Leader").length).toBeGreaterThan(0);
  });

  it("gives a supervising Area Leader only the Cell Leader reassignment control", async () => {
    const interaction = userEvent.setup();
    authenticateAs("area_leader");
    mockedOptions.mockResolvedValue([
      areaLeader,
      cellLeader,
      replacementCellLeader,
    ]);
    mockedList.mockResolvedValue([
      graceCell,
      {
        ...graceCell,
        id: 11,
        name: "Outside Cell",
        area_leader: otherAreaLeader,
      },
    ]);
    renderPage();
    await screen.findByRole("heading", { name: "Grace Cell" });

    expect(
      screen.queryByRole("button", {
        name: "Manage leadership for Grace Cell",
      }),
    ).not.toBeInTheDocument();
    await interaction.click(
      screen.getByRole("button", {
        name: "Reassign Cell Leader for Grace Cell",
      }),
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("New Cell Leader")).toBeInTheDocument();
    expect(
      within(dialog).queryByLabelText("New Area Leader"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "Reassign Cell Leader for Outside Cell",
      }),
    ).not.toBeInTheDocument();
  });

  it("lets a Coordinator reassign an Area Leader and updates the card immediately", async () => {
    const interaction = userEvent.setup();
    authenticateAs("coordinator");
    mockedAssignAreaLeader.mockResolvedValue({
      ...graceCell,
      area_leader: otherAreaLeader,
    });
    renderPage();
    await screen.findByRole("heading", { name: "Grace Cell" });
    await interaction.click(
      screen.getByRole("button", {
        name: "Manage leadership for Grace Cell",
      }),
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("New Cell Leader")).toBeInTheDocument();
    await interaction.selectOptions(
      within(dialog).getByLabelText("New Area Leader"),
      String(otherAreaLeader.id),
    );
    await interaction.click(
      within(dialog).getByRole("button", {
        name: "Review Area Leader change",
      }),
    );
    await interaction.click(
      within(dialog).getByRole("button", { name: "Confirm reassignment" }),
    );

    expect(mockedAssignAreaLeader).toHaveBeenCalledWith(
      graceCell.id,
      otherAreaLeader.id,
    );
    expect(
      await screen.findByText(
        "Grace Cell's Area Leader is now Other Area.",
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Other Area").length).toBeGreaterThan(0);
  });

  it.each([
    "cell_leader",
    "membership_lead",
    "call_centre_member",
  ] satisfies UserRole[])(
    "does not expose leadership management to a %s",
    async (role) => {
      authenticateAs(role);
      renderPage();
      await screen.findByRole("heading", { name: "Grace Cell" });

      expect(
        screen.queryByRole("button", {
          name: /leadership for Grace Cell|Reassign Cell Leader for Grace Cell/,
        }),
      ).not.toBeInTheDocument();
    },
  );

  it("blocks an incompatible Area Leader change until Cell leadership changes", async () => {
    const interaction = userEvent.setup();
    mockedList.mockResolvedValue([
      {
        ...graceCell,
        leader: areaLeader,
      },
    ]);
    renderPage();
    await screen.findByRole("heading", { name: "Grace Cell" });
    await interaction.click(
      screen.getByRole("button", {
        name: "Manage leadership for Grace Cell",
      }),
    );
    const dialog = screen.getByRole("dialog");

    await interaction.selectOptions(
      within(dialog).getByLabelText("New Area Leader"),
      String(otherAreaLeader.id),
    );

    expect(
      within(dialog).getByText(
        /Amara Area also leads this cell. Assign a Cell Leader first/,
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", {
        name: "Review Area Leader change",
      }),
    ).toBeDisabled();
    expect(mockedAssignAreaLeader).not.toHaveBeenCalled();
  });

  it("displays server leadership validation and keeps the dialog open", async () => {
    const interaction = userEvent.setup();
    mockedAssignAreaLeader.mockRejectedValue(
      axiosFailure({
        leader: [
          "Assign a compatible Cell Leader before changing the Area Leader.",
        ],
      }),
    );
    renderPage();
    await screen.findByRole("heading", { name: "Grace Cell" });
    await interaction.click(
      screen.getByRole("button", {
        name: "Manage leadership for Grace Cell",
      }),
    );
    const dialog = screen.getByRole("dialog");
    await interaction.selectOptions(
      within(dialog).getByLabelText("New Area Leader"),
      String(otherAreaLeader.id),
    );
    await interaction.click(
      within(dialog).getByRole("button", {
        name: "Review Area Leader change",
      }),
    );
    await interaction.click(
      within(dialog).getByRole("button", { name: "Confirm reassignment" }),
    );

    expect(
      await within(dialog).findByText(
        "Assign a compatible Cell Leader before changing the Area Leader.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
