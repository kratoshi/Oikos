import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createCareCheckIn,
  deleteCareCheckIn,
  updateCareCheckIn,
  type CareCheckIn,
  type MemberActivity,
} from "../api/memberCare";
import {
  memberCareKeys,
  useCreateCareCheckIn,
  useDeleteCareCheckIn,
  useUpdateCareCheckIn,
} from "./useMemberCare";

vi.mock("../api/memberCare", async (importOriginal) => {
  const original = await importOriginal<typeof import("../api/memberCare")>();
  return {
    ...original,
    createCareCheckIn: vi.fn(),
    updateCareCheckIn: vi.fn(),
    deleteCareCheckIn: vi.fn(),
  };
});

const mockedCreate = vi.mocked(createCareCheckIn);
const mockedUpdate = vi.mocked(updateCareCheckIn);
const mockedDelete = vi.mocked(deleteCareCheckIn);

const group = {
  id: 7,
  name: "Grace Cell",
  leader: {
    id: 6,
    username: "leader",
    first_name: "",
    last_name: "",
  },
  area_leader: null,
  meeting_day: "saturday" as const,
  meeting_time: "17:00:00",
  location: "1 Oikos Way",
  capacity: null,
};

const checkIn: CareCheckIn = {
  id: 41,
  membership_id: 21,
  cell_group: group,
  checked_in_by: group.leader,
  check_in_date: "2026-07-27",
  notes: "Initial care",
  member_status_at_time: "at_risk",
  created_at: "2026-07-27T10:00:00Z",
  updated_at: "2026-07-27T10:00:00Z",
  can_edit: true,
  can_delete: false,
};

const activity = {
  member: {
    id: 11,
    name: "Ada Member",
    phone: "0801",
    source: "existing_member",
  },
  current_membership: null,
  current_status: "at_risk",
  is_retained: false,
  retained_at: null,
  attendance: [],
  status_transitions: [],
  check_ins: [],
} satisfies MemberActivity;

function queryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={client}>
        {children}
      </QueryClientProvider>
    );
  };
}

describe("member care mutation hooks", () => {
  beforeEach(() => {
    mockedCreate.mockReset();
    mockedUpdate.mockReset();
    mockedDelete.mockReset();
  });

  it("adds and replaces a check-in in the member activity cache", async () => {
    const client = queryClient();
    client.setQueryData(memberCareKeys.activity(11), activity);
    mockedCreate.mockResolvedValue(checkIn);
    mockedUpdate.mockResolvedValue({
      ...checkIn,
      notes: "Updated care",
    });
    const create = renderHook(() => useCreateCareCheckIn(11), {
      wrapper: wrapper(client),
    });
    const update = renderHook(() => useUpdateCareCheckIn(11), {
      wrapper: wrapper(client),
    });

    await act(async () => {
      await create.result.current.mutateAsync({
        check_in_date: checkIn.check_in_date,
        notes: checkIn.notes,
      });
    });
    expect(
      client.getQueryData<MemberActivity>(
        memberCareKeys.activity(11),
      )?.check_ins,
    ).toEqual([checkIn]);

    client.setQueryData(memberCareKeys.activity(11), {
      ...activity,
      check_ins: [checkIn],
    });
    await act(async () => {
      await update.result.current.mutateAsync({
        checkInId: 41,
        check_in_date: checkIn.check_in_date,
        notes: "Updated care",
      });
    });
    expect(
      client.getQueryData<MemberActivity>(
        memberCareKeys.activity(11),
      )?.check_ins[0].notes,
    ).toBe("Updated care");
  });

  it("removes a deleted check-in and invalidates first-timer activity", async () => {
    const client = queryClient();
    client.setQueryData(memberCareKeys.activity(11), {
      ...activity,
      check_ins: [checkIn],
    });
    const firstTimerKey = memberCareKeys.firstTimerActivity("reference");
    client.setQueryData(firstTimerKey, {});
    mockedDelete.mockResolvedValue();
    const { result } = renderHook(() => useDeleteCareCheckIn(11), {
      wrapper: wrapper(client),
    });

    await act(async () => {
      await result.current.mutateAsync(41);
    });

    expect(
      client.getQueryData<MemberActivity>(
        memberCareKeys.activity(11),
      )?.check_ins,
    ).toEqual([]);
    expect(client.getQueryState(firstTimerKey)?.isInvalidated).toBe(true);
  });
});
