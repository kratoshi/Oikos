import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  createCareCheckIn,
  deleteCareCheckIn,
  getFirstTimerCellActivity,
  getMemberActivity,
  updateCareCheckIn,
  type CareCheckIn,
  type CareCheckInInput,
  type MemberActivity,
} from "../api/memberCare";

export const memberCareKeys = {
  all: ["member-care"] as const,
  activities: () => [...memberCareKeys.all, "activity"] as const,
  activity: (memberId: number) =>
    [...memberCareKeys.activities(), memberId] as const,
  firstTimerActivities: () =>
    [...memberCareKeys.all, "first-timer-activity"] as const,
  firstTimerActivity: (reference: string) =>
    [...memberCareKeys.firstTimerActivities(), reference] as const,
};

export function useMemberActivity(memberId: number) {
  return useQuery({
    queryKey: memberCareKeys.activity(memberId),
    queryFn: () => getMemberActivity(memberId),
    enabled: memberId > 0,
  });
}

export function useFirstTimerCellActivity(
  reference: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: memberCareKeys.firstTimerActivity(reference),
    queryFn: () => getFirstTimerCellActivity(reference),
    enabled: enabled && Boolean(reference),
  });
}

function synchronizeCheckIn(
  queryClient: ReturnType<typeof useQueryClient>,
  memberId: number,
  checkIn: CareCheckIn,
) {
  queryClient.setQueryData<MemberActivity>(
    memberCareKeys.activity(memberId),
    (current) =>
      current
        ? {
            ...current,
            check_ins: [
              ...current.check_ins.filter((item) => item.id !== checkIn.id),
              checkIn,
            ],
          }
        : current,
  );
  void queryClient.invalidateQueries({
    queryKey: memberCareKeys.firstTimerActivities(),
  });
}

export function useCreateCareCheckIn(memberId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CareCheckInInput) =>
      createCareCheckIn(memberId, input),
    onSuccess: (created) => {
      synchronizeCheckIn(queryClient, memberId, created);
      void queryClient.invalidateQueries({
        queryKey: memberCareKeys.activity(memberId),
      });
    },
  });
}

interface UpdateCareCheckInInput extends CareCheckInInput {
  checkInId: number;
}

export function useUpdateCareCheckIn(memberId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ checkInId, ...input }: UpdateCareCheckInInput) =>
      updateCareCheckIn(memberId, checkInId, input),
    onSuccess: (updated) => {
      synchronizeCheckIn(queryClient, memberId, updated);
      void queryClient.invalidateQueries({
        queryKey: memberCareKeys.activity(memberId),
      });
    },
  });
}

export function useDeleteCareCheckIn(memberId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (checkInId: number) =>
      deleteCareCheckIn(memberId, checkInId),
    onSuccess: (_result, checkInId) => {
      queryClient.setQueryData<MemberActivity>(
        memberCareKeys.activity(memberId),
        (current) =>
          current
            ? {
                ...current,
                check_ins: current.check_ins.filter(
                  (item) => item.id !== checkInId,
                ),
              }
            : current,
      );
      void queryClient.invalidateQueries({
        queryKey: memberCareKeys.activity(memberId),
      });
      void queryClient.invalidateQueries({
        queryKey: memberCareKeys.firstTimerActivities(),
      });
    },
  });
}
