import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  assignFirstTimer,
  createCellMember,
  transferCellMembers,
  updateCellMemberStatus,
  type AssignmentResult,
  type CellMember,
  type TransferResult,
} from "../api/cellGroups";
import {
  integrateFirstTimer,
  type FirstTimerDetail,
} from "../api/firstTimers";
import {
  cellGroupKeys,
  useAssignFirstTimer,
  useCreateCellMember,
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
    assignFirstTimer: vi.fn(),
    createCellMember: vi.fn(),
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
const mockedCreateMember = vi.mocked(createCellMember);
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
    mockedCreateMember.mockReset();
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
