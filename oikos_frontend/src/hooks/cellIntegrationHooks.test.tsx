import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  assignCellGroupAreaLeader,
  assignCellGroupLeader,
  assignFirstTimer,
  createCellMember,
  submitCellGroupAttendance,
  transferCellMembers,
  updateCellMemberStatus,
  type AttendanceSnapshot,
  type AssignmentResult,
  type CellGroup,
  type CellMember,
  type TransferResult,
} from "../api/cellGroups";
import {
  integrateFirstTimer,
  type FirstTimerDetail,
} from "../api/firstTimers";
import {
  cellGroupKeys,
  useAssignCellGroupAreaLeader,
  useAssignCellGroupLeader,
  useAssignFirstTimer,
  useCreateCellMember,
  useSubmitCellGroupAttendance,
  useTransferCellMembers,
  useUpdateCellMemberStatus,
} from "./useCellGroups";
import {
  firstTimerKeys,
  useIntegrateFirstTimer,
} from "./useFirstTimers";

vi.mock("../api/cellGroups", async (importOriginal) => {
  const original = await importOriginal<typeof import("../api/cellGroups")>();
  return {
    ...original,
    assignCellGroupAreaLeader: vi.fn(),
    assignCellGroupLeader: vi.fn(),
    assignFirstTimer: vi.fn(),
    createCellMember: vi.fn(),
    submitCellGroupAttendance: vi.fn(),
    transferCellMembers: vi.fn(),
    updateCellMemberStatus: vi.fn(),
  };
});
vi.mock("../api/firstTimers", async (importOriginal) => {
  const original = await importOriginal<typeof import("../api/firstTimers")>();
  return {
    ...original,
    integrateFirstTimer: vi.fn(),
  };
});

const mockedAssign = vi.mocked(assignFirstTimer);
const mockedAssignAreaLeader = vi.mocked(assignCellGroupAreaLeader);
const mockedAssignLeader = vi.mocked(assignCellGroupLeader);
const mockedCreateMember = vi.mocked(createCellMember);
const mockedSubmitAttendance = vi.mocked(submitCellGroupAttendance);
const mockedTransfer = vi.mocked(transferCellMembers);
const mockedUpdateStatus = vi.mocked(updateCellMemberStatus);
const mockedIntegrate = vi.mocked(integrateFirstTimer);

const member: CellMember = {
  id: 11,
  name: "Ada Member",
  phone: "0801",
  source: "existing_member",
  show_first_timer_badge: false,
  first_timer_reference: null,
  joined_date: "2026-07-20",
  status: "active",
  status_updated_at: "2026-07-20T10:00:00Z",
  current_membership: null,
};

function wrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>
        {children}
      </QueryClientProvider>
    );
  };
}

function queryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

describe("Cell integration query hooks", () => {
  beforeEach(() => {
    mockedAssign.mockReset();
    mockedAssignAreaLeader.mockReset();
    mockedAssignLeader.mockReset();
    mockedCreateMember.mockReset();
    mockedSubmitAttendance.mockReset();
    mockedTransfer.mockReset();
    mockedUpdateStatus.mockReset();
    mockedIntegrate.mockReset();
  });

  it("adds a created member to the active roster cache immediately", async () => {
    const client = queryClient();
    client.setQueryData<CellMember[]>(cellGroupKeys.roster(7), []);
    mockedCreateMember.mockResolvedValue(member);
    const { result } = renderHook(() => useCreateCellMember(7), {
      wrapper: wrapper(client),
    });

    await act(async () => {
      await result.current.mutateAsync({ name: member.name, phone: member.phone });
    });

    expect(client.getQueryData(cellGroupKeys.roster(7))).toEqual([member]);
  });

  it("synchronizes leadership across directory, detail, and nested roster caches", async () => {
    const client = queryClient();
    const originalGroup = {
      id: 7,
      name: "Grace Cell",
      leader: {
        id: 10,
        username: "old-leader",
        first_name: "Old",
        last_name: "Leader",
      },
      area_leader: {
        id: 20,
        username: "area",
        first_name: "Area",
        last_name: "Leader",
      },
      meeting_day: "saturday",
      meeting_time: "17:00",
      location: "1 Oikos Way",
      capacity: null,
    } satisfies CellGroup;
    const replacementLeader = {
      ...originalGroup,
      leader: {
        id: 11,
        username: "new-leader",
        first_name: "New",
        last_name: "Leader",
      },
    };
    const replacementArea = {
      ...replacementLeader,
      area_leader: {
        id: 21,
        username: "new-area",
        first_name: "New",
        last_name: "Area",
      },
    };
    const rosterMember = {
      ...member,
      current_membership: {
        id: 30,
        cell_group: originalGroup,
        started_at: "2026-07-20T10:00:00Z",
        retention_started_at: "2026-07-20T10:00:00Z",
        is_retained: false,
        retained_at: null,
      },
    };
    client.setQueryData(cellGroupKeys.list(), [originalGroup]);
    client.setQueryData(cellGroupKeys.detail(7), originalGroup);
    client.setQueryData(cellGroupKeys.roster(7), [rosterMember]);
    mockedAssignLeader.mockResolvedValue(replacementLeader);
    mockedAssignAreaLeader.mockResolvedValue(replacementArea);
    const leader = renderHook(() => useAssignCellGroupLeader(), {
      wrapper: wrapper(client),
    });
    const area = renderHook(() => useAssignCellGroupAreaLeader(), {
      wrapper: wrapper(client),
    });

    await act(async () => {
      await leader.result.current.mutateAsync({
        cellGroupId: 7,
        leaderId: 11,
      });
    });

    expect(
      client.getQueryData<CellGroup[]>(cellGroupKeys.list())?.[0].leader.id,
    ).toBe(11);
    expect(
      client.getQueryData<CellGroup>(cellGroupKeys.detail(7))?.leader.id,
    ).toBe(11);
    expect(
      client.getQueryData<CellMember[]>(cellGroupKeys.roster(7))?.[0]
        .current_membership?.cell_group.leader.id,
    ).toBe(11);

    await act(async () => {
      await area.result.current.mutateAsync({
        cellGroupId: 7,
        areaLeaderId: 21,
      });
    });

    expect(
      client.getQueryData<CellGroup[]>(cellGroupKeys.list())?.[0].area_leader
        ?.id,
    ).toBe(21);
    expect(
      client.getQueryData<CellGroup>(cellGroupKeys.detail(7))?.area_leader?.id,
    ).toBe(21);
  });

  it("replaces member status across cached rosters", async () => {
    const client = queryClient();
    client.setQueryData<CellMember[]>(cellGroupKeys.roster(7), [member]);
    const inactive = { ...member, status: "inactive" as const };
    mockedUpdateStatus.mockResolvedValue(inactive);
    const { result } = renderHook(() => useUpdateCellMemberStatus(), {
      wrapper: wrapper(client),
    });

    await act(async () => {
      await result.current.mutateAsync({
        memberId: member.id,
        status: "inactive",
      });
    });

    expect(client.getQueryData<CellMember[]>(cellGroupKeys.roster(7))?.[0].status)
      .toBe("inactive");
  });

  it("stores submitted attendance and invalidates the affected roster", async () => {
    const client = queryClient();
    const snapshot = {
      id: 41,
      cell_group_id: 7,
      meeting_date: "2026-07-25",
      submitted: true,
      first_submitted_at: "2026-07-25T18:00:00Z",
      updated_at: "2026-07-25T18:00:00Z",
      editable_until: "2026-08-01T18:00:00Z",
      is_editable: true,
      records: [
        {
          membership_id: 21,
          member_id: member.id,
          member_name: member.name,
          member_status: "at_risk",
          member_source: member.source,
          present: false,
        },
      ],
    } satisfies AttendanceSnapshot;
    client.setQueryData(cellGroupKeys.roster(7), [member]);
    const notificationKey = ["notifications", "inbox"];
    client.setQueryData(notificationKey, {
      unread_count: 0,
      notifications: [],
    });
    mockedSubmitAttendance.mockResolvedValue(snapshot);
    const { result } = renderHook(() => useSubmitCellGroupAttendance(7), {
      wrapper: wrapper(client),
    });

    await act(async () => {
      await result.current.mutateAsync({
        meeting_date: "2026-07-25",
        present_member_ids: [11],
      });
    });

    expect(
      client.getQueryData(cellGroupKeys.attendance(7, "2026-07-25")),
    ).toEqual(snapshot);
    expect(
      client.getQueryData<CellMember[]>(cellGroupKeys.roster(7))?.[0].status,
    ).toBe("at_risk");
    expect(client.getQueryState(cellGroupKeys.roster(7))?.isInvalidated).toBe(
      true,
    );
    expect(client.getQueryState(notificationKey)?.isInvalidated).toBe(true);
  });

  it("invalidates pipeline and Cell Group data after assignment and transfer", async () => {
    const client = queryClient();
    const firstTimerListKey = [...firstTimerKeys.lists(), "test"];
    client.setQueryData(firstTimerListKey, []);
    client.setQueryData(cellGroupKeys.list(), []);
    mockedAssign.mockResolvedValue({} as AssignmentResult);
    mockedTransfer.mockResolvedValue({} as TransferResult);
    const assignment = renderHook(() => useAssignFirstTimer(), {
      wrapper: wrapper(client),
    });
    const transfer = renderHook(() => useTransferCellMembers(), {
      wrapper: wrapper(client),
    });

    await act(async () => {
      await assignment.result.current.mutateAsync({
        cellGroupId: 7,
        firstTimerReference: "a6f81731-2288-4e4b-8ab4-ab68bcd9c347",
      });
    });
    expect(client.getQueryState(firstTimerListKey)?.isInvalidated).toBe(true);
    expect(client.getQueryState(cellGroupKeys.list())?.isInvalidated).toBe(true);

    client.setQueryData(firstTimerListKey, []);
    client.setQueryData(cellGroupKeys.list(), []);
    await act(async () => {
      await transfer.result.current.mutateAsync({
        targetCellGroupId: 8,
        memberIds: [11],
      });
    });
    expect(client.getQueryState(firstTimerListKey)?.isInvalidated).toBe(true);
    expect(client.getQueryState(cellGroupKeys.list())?.isInvalidated).toBe(true);
  });

  it("updates detail and invalidates roster data after Integration", async () => {
    const client = queryClient();
    const reference = "a6f81731-2288-4e4b-8ab4-ab68bcd9c347";
    const updated = {
      reference,
      follow_up: { stage: "integrated" },
    } as FirstTimerDetail;
    client.setQueryData(firstTimerKeys.detail(reference), {
      ...updated,
      follow_up: { stage: "assigned" },
    });
    client.setQueryData(cellGroupKeys.roster(7), [member]);
    mockedIntegrate.mockResolvedValue(updated);
    const { result } = renderHook(() => useIntegrateFirstTimer(), {
      wrapper: wrapper(client),
    });

    await act(async () => {
      await result.current.mutateAsync(reference);
    });

    expect(
      client.getQueryData<FirstTimerDetail>(
        firstTimerKeys.detail(reference),
      )?.follow_up.stage,
    ).toBe("integrated");
    expect(client.getQueryState(cellGroupKeys.roster(7))?.isInvalidated).toBe(
      true,
    );
  });
});
