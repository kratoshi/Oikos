import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  assignCellGroupAreaLeader,
  assignCellGroupLeader,
  assignFirstTimer,
  createCellGroup,
  createCellMember,
  getCellGroup,
  getCellGroupAttendance,
  listCellGroups,
  listCellMembers,
  listLeadershipOptions,
  submitCellGroupAttendance,
  transferCellMembers,
  updateCellMemberStatus,
  type AttendanceSnapshot,
  type CellGroup,
  type CellMember,
  type CellMemberStatus,
  type CreateCellMemberInput,
  type CreateCellGroupInput,
  type SubmitAttendanceInput,
} from "../api/cellGroups";

export const cellGroupKeys = {
  all: ["cell-groups"] as const,
  list: () => [...cellGroupKeys.all, "list"] as const,
  details: () => [...cellGroupKeys.all, "detail"] as const,
  detail: (cellGroupId: number) =>
    [...cellGroupKeys.details(), cellGroupId] as const,
  rosters: () => [...cellGroupKeys.all, "roster"] as const,
  roster: (cellGroupId: number) =>
    [...cellGroupKeys.rosters(), cellGroupId] as const,
  attendance: (cellGroupId: number, meetingDate: string) =>
    [...cellGroupKeys.all, "attendance", cellGroupId, meetingDate] as const,
  leadershipOptions: () =>
    [...cellGroupKeys.all, "leadership-options"] as const,
};

export function useCellGroups() {
  return useQuery({
    queryKey: cellGroupKeys.list(),
    queryFn: listCellGroups,
  });
}

export function useCellGroup(cellGroupId: number) {
  return useQuery({
    queryKey: cellGroupKeys.detail(cellGroupId),
    queryFn: () => getCellGroup(cellGroupId),
    enabled: cellGroupId > 0,
  });
}

export function useCellMembers(cellGroupId: number) {
  return useQuery({
    queryKey: cellGroupKeys.roster(cellGroupId),
    queryFn: () => listCellMembers(cellGroupId),
    enabled: cellGroupId > 0,
  });
}

export function useCellGroupAttendance(
  cellGroupId: number,
  meetingDate: string,
) {
  return useQuery({
    queryKey: cellGroupKeys.attendance(cellGroupId, meetingDate),
    queryFn: () => getCellGroupAttendance(cellGroupId, meetingDate),
    enabled: cellGroupId > 0 && Boolean(meetingDate),
  });
}

export function useSubmitCellGroupAttendance(cellGroupId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SubmitAttendanceInput) =>
      submitCellGroupAttendance(cellGroupId, input),
    onSuccess: (snapshot) => {
      queryClient.setQueryData<AttendanceSnapshot>(
        cellGroupKeys.attendance(cellGroupId, snapshot.meeting_date),
        snapshot,
      );
      const statuses = new Map(
        snapshot.records.map((record) => [
          record.member_id,
          record.member_status,
        ]),
      );
      queryClient.setQueryData<CellMember[]>(
        cellGroupKeys.roster(cellGroupId),
        (current) =>
          current?.map((member) => {
            const status = statuses.get(member.id);
            return status && status !== member.status
              ? { ...member, status }
              : member;
          }),
      );
      void queryClient.invalidateQueries({
        queryKey: cellGroupKeys.roster(cellGroupId),
      });
      void queryClient.invalidateQueries({
        queryKey: ["notifications"],
      });
    },
  });
}

export function useLeadershipOptions(enabled: boolean) {
  return useQuery({
    queryKey: cellGroupKeys.leadershipOptions(),
    queryFn: listLeadershipOptions,
    enabled,
  });
}

export function useCreateCellGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCellGroupInput) => createCellGroup(input),
    onSuccess: (created) => {
      queryClient.setQueryData<CellGroup[]>(cellGroupKeys.list(), (current) =>
        [...(current ?? []).filter((group) => group.id !== created.id), created].sort(
          (left, right) => left.name.localeCompare(right.name),
        ),
      );
    },
  });
}

function synchronizeCellGroup(
  queryClient: ReturnType<typeof useQueryClient>,
  updated: CellGroup,
) {
  queryClient.setQueryData<CellGroup[]>(cellGroupKeys.list(), (current) =>
    current?.map((group) => (group.id === updated.id ? updated : group)),
  );
  queryClient.setQueryData(cellGroupKeys.detail(updated.id), updated);
  queryClient.setQueriesData<CellMember[]>(
    { queryKey: cellGroupKeys.rosters() },
    (current) =>
      current?.map((member) =>
        member.current_membership?.cell_group.id === updated.id
          ? {
              ...member,
              current_membership: {
                ...member.current_membership,
                cell_group: updated,
              },
            }
          : member,
      ),
  );
}

interface AssignLeaderInput {
  cellGroupId: number;
  leaderId: number;
}

export function useAssignCellGroupLeader() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ cellGroupId, leaderId }: AssignLeaderInput) =>
      assignCellGroupLeader(cellGroupId, leaderId),
    onSuccess: (updated) => synchronizeCellGroup(queryClient, updated),
  });
}

interface AssignAreaLeaderInput {
  cellGroupId: number;
  areaLeaderId: number;
}

export function useAssignCellGroupAreaLeader() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ cellGroupId, areaLeaderId }: AssignAreaLeaderInput) =>
      assignCellGroupAreaLeader(cellGroupId, areaLeaderId),
    onSuccess: (updated) => synchronizeCellGroup(queryClient, updated),
  });
}

export function useCreateCellMember(cellGroupId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCellMemberInput) =>
      createCellMember(cellGroupId, input),
    onSuccess: (created) => {
      queryClient.setQueryData<CellMember[]>(
        cellGroupKeys.roster(cellGroupId),
        (current) =>
          [...(current ?? []).filter((member) => member.id !== created.id), created]
            .sort((left, right) => left.name.localeCompare(right.name)),
      );
      void queryClient.invalidateQueries({ queryKey: cellGroupKeys.list() });
      void queryClient.invalidateQueries({
        queryKey: cellGroupKeys.detail(cellGroupId),
      });
    },
  });
}

interface AssignmentInput {
  cellGroupId: number;
  firstTimerReference: string;
}

export function useAssignFirstTimer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ cellGroupId, firstTimerReference }: AssignmentInput) =>
      assignFirstTimer(cellGroupId, firstTimerReference),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["first-timers"] }),
        queryClient.invalidateQueries({ queryKey: cellGroupKeys.all }),
      ]),
  });
}

interface StatusInput {
  memberId: number;
  status: Extract<CellMemberStatus, "active" | "inactive">;
}

export function useUpdateCellMemberStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId, status }: StatusInput) =>
      updateCellMemberStatus(memberId, status),
    onSuccess: (updated) => {
      queryClient.setQueriesData<CellMember[]>(
        { queryKey: cellGroupKeys.rosters() },
        (current) =>
          current?.map((member) =>
            member.id === updated.id ? updated : member,
          ),
      );
    },
  });
}

interface TransferInput {
  targetCellGroupId: number;
  memberIds: number[];
}

export function useTransferCellMembers() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ targetCellGroupId, memberIds }: TransferInput) =>
      transferCellMembers(targetCellGroupId, memberIds),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: cellGroupKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["first-timers"] }),
      ]),
  });
}
