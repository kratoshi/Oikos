import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import App from "./App";
import type { UserRole } from "./api/auth";
import {
  useCellGroup,
  useCellGroupAttendance,
  useCellGroups,
  useCellMembers,
  useLeadershipOptions,
  useSubmitCellGroupAttendance,
  useTransferCellMembers,
  useUpdateCellMemberStatus,
} from "./hooks/useCellGroups";
import { useFirstTimers } from "./hooks/useFirstTimers";
import { useHealth } from "./hooks/useHealth";
import {
  useCreateCareCheckIn,
  useDeleteCareCheckIn,
  useMemberActivity,
  useUpdateCareCheckIn,
} from "./hooks/useMemberCare";
import {
  useMarkNotificationRead,
  useNotifications,
} from "./hooks/useNotifications";
import { useReportSummary } from "./hooks/useReports";
import { reportSummaryFor } from "./test/reportSummary";

const mockedUseAuth = vi.hoisted(() => vi.fn());

vi.mock("./auth/AuthContext", () => ({
  useAuth: mockedUseAuth,
}));

vi.mock("./hooks/useHealth", () => ({
  useHealth: vi.fn(),
}));
vi.mock("./hooks/useFirstTimers", async (importOriginal) => {
  const original = await importOriginal<typeof import("./hooks/useFirstTimers")>();
  return {
    ...original,
    useFirstTimers: vi.fn(),
  };
});
vi.mock("./hooks/useCellGroups", () => ({
  useCellGroups: vi.fn(),
  useCellGroup: vi.fn(),
  useCellGroupAttendance: vi.fn(),
  useCellMembers: vi.fn(),
  useLeadershipOptions: vi.fn(),
  useSubmitCellGroupAttendance: vi.fn(),
  useCreateCellGroup: vi.fn(),
  useCreateCellMember: vi.fn(),
  useAssignFirstTimer: vi.fn(),
  useUpdateCellMemberStatus: vi.fn(),
  useTransferCellMembers: vi.fn(),
}));
vi.mock("./hooks/useMemberCare", () => ({
  useMemberActivity: vi.fn(),
  useCreateCareCheckIn: vi.fn(),
  useUpdateCareCheckIn: vi.fn(),
  useDeleteCareCheckIn: vi.fn(),
  useFirstTimerCellActivity: vi.fn(),
}));
vi.mock("./hooks/useNotifications", () => ({
  useNotifications: vi.fn(),
  useMarkNotificationRead: vi.fn(),
}));
vi.mock("./hooks/useReports", () => ({
  useReportSummary: vi.fn(),
}));

const mockedUseHealth = vi.mocked(useHealth);
const mockedUseFirstTimers = vi.mocked(useFirstTimers);
const mockedUseCellGroups = vi.mocked(useCellGroups);
const mockedUseCellGroup = vi.mocked(useCellGroup);
const mockedUseAttendance = vi.mocked(useCellGroupAttendance);
const mockedUseCellMembers = vi.mocked(useCellMembers);
const mockedUseLeadershipOptions = vi.mocked(useLeadershipOptions);
const mockedUseSubmitAttendance = vi.mocked(useSubmitCellGroupAttendance);
const mockedUseStatusMutation = vi.mocked(useUpdateCellMemberStatus);
const mockedUseTransferMutation = vi.mocked(useTransferCellMembers);
const mockedUseMemberActivity = vi.mocked(useMemberActivity);
const mockedUseCreateCheckIn = vi.mocked(useCreateCareCheckIn);
const mockedUseUpdateCheckIn = vi.mocked(useUpdateCareCheckIn);
const mockedUseDeleteCheckIn = vi.mocked(useDeleteCareCheckIn);
const mockedUseNotifications = vi.mocked(useNotifications);
const mockedUseMarkNotificationRead = vi.mocked(useMarkNotificationRead);
const mockedUseReportSummary = vi.mocked(useReportSummary);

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

describe("application routes", () => {
  beforeEach(() => {
    mockedUseHealth.mockReturnValue(healthResult());
    mockedUseFirstTimers.mockReturnValue({
      data: {
        pages: [
          {
            count: 0,
            next: null,
            previous: null,
            results: [],
          },
        ],
        pageParams: [1],
      },
      isPending: false,
      isError: false,
      isSuccess: true,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useFirstTimers>);
    mockedUseCellGroups.mockReturnValue({
      data: [],
      error: null,
      isPending: false,
      isError: false,
      isSuccess: true,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useCellGroups>);
    mockedUseLeadershipOptions.mockReturnValue({
      data: [],
      error: null,
      isPending: false,
      isError: false,
      isSuccess: true,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useLeadershipOptions>);
    mockedUseCellGroup.mockReturnValue({
      data: {
        id: 7,
        name: "Grace Cell",
        leader: {
          id: 1,
          username: "cell_leader",
          first_name: "",
          last_name: "",
        },
        area_leader: null,
        meeting_day: "saturday",
        meeting_time: "17:00:00",
        location: "1 Oikos Way",
        capacity: 20,
      },
      isPending: false,
      isError: false,
      isSuccess: true,
      error: null,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useCellGroup>);
    mockedUseCellMembers.mockReturnValue({
      data: [],
      isPending: false,
      isError: false,
      isSuccess: true,
      error: null,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useCellMembers>);
    mockedUseAttendance.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: false,
      isSuccess: false,
      error: null,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useCellGroupAttendance>);
    mockedUseSubmitAttendance.mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useSubmitCellGroupAttendance>);
    mockedUseStatusMutation.mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useUpdateCellMemberStatus>);
    mockedUseTransferMutation.mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useTransferCellMembers>);
    mockedUseMemberActivity.mockReturnValue({
      data: {
        member: {
          id: 11,
          name: "Ada Member",
          phone: "0801",
          source: "existing_member",
        },
        current_membership: null,
        current_status: "active",
        is_retained: false,
        retained_at: null,
        attendance: [],
        status_transitions: [],
        check_ins: [],
      },
      isPending: false,
      isError: false,
      isSuccess: true,
      error: null,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useMemberActivity>);
    for (const mock of [
      mockedUseCreateCheckIn,
      mockedUseUpdateCheckIn,
      mockedUseDeleteCheckIn,
    ]) {
      mock.mockReturnValue({
        mutate: vi.fn(),
        isPending: false,
      } as never);
    }
    mockedUseNotifications.mockReturnValue({
      data: { unread_count: 0, notifications: [] },
      isPending: false,
      isError: false,
      isSuccess: true,
      error: null,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useNotifications>);
    mockedUseMarkNotificationRead.mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
      variables: undefined,
    } as unknown as ReturnType<typeof useMarkNotificationRead>);
    mockedUseReportSummary.mockReturnValue({
      data: reportSummaryFor("admin"),
      isPending: false,
      isError: false,
      isSuccess: true,
      error: null,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useReportSummary>);
    authenticateAs("admin");
  });

  it("redirects an authenticated user away from /login", () => {
    renderRoute("/login");

    expect(
      screen.getByRole("heading", {
        name: "Welcome back, admin.",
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

  it("renders the role-scoped reporting dashboard at /dashboard", () => {
    renderRoute("/dashboard");

    expect(
      screen.getByRole("heading", {
        name: "Welcome back, admin.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Ministry overview")).toBeInTheDocument();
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
    ["call_centre_member", "/attendance"],
    ["call_centre_member", "/reports"],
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

  it("allows every Area Leader to open their scoped follow-up board", () => {
    authenticateAs("area_leader");
    renderRoute("/follow-up");

    expect(
      screen.getByRole("heading", { name: "Follow-up pipeline" }),
    ).toBeInTheDocument();
  });

  it("allows every Area Leader to open attendance for supervised cells", () => {
    authenticateAs("area_leader");
    renderRoute("/attendance");

    expect(
      screen.getByRole("heading", { name: "Attendance" }),
    ).toBeInTheDocument();
  });

  it.each([
    "admin",
    "coordinator",
    "membership_lead",
    "area_leader",
    "cell_leader",
  ] satisfies UserRole[])(
    "allows a %s to open its server-scoped reports",
    (role) => {
      authenticateAs(role);
      mockedUseReportSummary.mockReturnValue({
        data: reportSummaryFor(role),
        isPending: false,
        isError: false,
        isSuccess: true,
        error: null,
        refetch: vi.fn(),
      } as unknown as ReturnType<typeof useReportSummary>);
      renderRoute("/reports");

      expect(
        screen.getByRole("heading", { name: "Reports" }),
      ).toBeInTheDocument();
    },
  );

  it.each(["membership_lead", "call_centre_member"] satisfies UserRole[])(
    "allows a %s to open the Cell Group assignment directory",
    (role) => {
      authenticateAs(role);
      renderRoute("/cell-groups");

      expect(
        screen.getByRole("heading", { name: "Cell groups" }),
      ).toBeInTheDocument();
      expect(screen.getByText(/This is an assignment directory/)).toBeInTheDocument();
    },
  );

  it("allows Cell Leaders to open a scoped roster", () => {
    authenticateAs("cell_leader");
    renderRoute("/cell-groups/7");

    expect(
      screen.getByRole("heading", { name: "Grace Cell" }),
    ).toBeInTheDocument();
  });

  it("allows Cell Leaders to open a scoped member care profile", () => {
    authenticateAs("cell_leader");
    renderRoute("/members/11");

    expect(
      screen.getByRole("heading", { name: "Ada Member" }),
    ).toBeInTheDocument();
  });

  it("blocks assignment-directory roles from direct roster routes", () => {
    authenticateAs("membership_lead");
    renderRoute("/cell-groups/7");

    expect(
      screen.getByRole("heading", {
        name: "You don’t have access to this page",
      }),
    ).toBeInTheDocument();
  });

  it("redirects the old first-timers route to the canonical follow-up board", () => {
    renderRoute("/first-timers");

    expect(
      screen.getByRole("heading", { name: "Follow-up pipeline" }),
    ).toBeInTheDocument();
  });
});
