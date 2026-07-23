import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import {
  addFollowUpNote,
  createFirstTimer,
  getFirstTimer,
  integrateFirstTimer,
  listFirstTimers,
  updateFollowUpStage,
  type CreateFirstTimerInput,
  type FirstTimerListFilters,
  type FollowUpStage,
} from "../api/firstTimers";

export const firstTimerKeys = {
  all: ["first-timers"] as const,
  lists: () => [...firstTimerKeys.all, "list"] as const,
  list: (filters: FirstTimerListFilters) =>
    [...firstTimerKeys.lists(), filters] as const,
  details: () => [...firstTimerKeys.all, "detail"] as const,
  detail: (reference: string) =>
    [...firstTimerKeys.details(), reference] as const,
};

export function useCreateFirstTimer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateFirstTimerInput) => createFirstTimer(input),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: firstTimerKeys.all }),
  });
}

export function useFirstTimers(filters: FirstTimerListFilters) {
  return useInfiniteQuery({
    queryKey: firstTimerKeys.list(filters),
    queryFn: ({ pageParam }) => listFirstTimers(filters, pageParam),
    initialPageParam: 1,
    getNextPageParam: (lastPage, pages) =>
      lastPage.next ? pages.length + 1 : undefined,
  });
}

export function useFirstTimer(reference: string | null) {
  return useQuery({
    queryKey: firstTimerKeys.detail(reference ?? ""),
    queryFn: () => getFirstTimer(reference!),
    enabled: Boolean(reference),
  });
}

interface StageMutationInput {
  followUpId: number;
  reference: string;
  stage: FollowUpStage;
}

export function useUpdateFollowUpStage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ followUpId, stage }: StageMutationInput) =>
      updateFollowUpStage(followUpId, stage),
    onSuccess: (_followUp, input) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: firstTimerKeys.lists() }),
        queryClient.invalidateQueries({
          queryKey: firstTimerKeys.detail(input.reference),
        }),
      ]),
  });
}

interface NoteMutationInput {
  followUpId: number;
  reference: string;
  body: string;
}

export function useAddFollowUpNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ followUpId, body }: NoteMutationInput) =>
      addFollowUpNote(followUpId, body),
    onSuccess: (_note, input) =>
      queryClient.invalidateQueries({
        queryKey: firstTimerKeys.detail(input.reference),
      }),
  });
}

export function useIntegrateFirstTimer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reference: string) => integrateFirstTimer(reference),
    onSuccess: (updated) => {
      queryClient.setQueryData(
        firstTimerKeys.detail(updated.reference),
        updated,
      );
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: firstTimerKeys.lists() }),
        queryClient.invalidateQueries({ queryKey: ["cell-groups"] }),
      ]);
    },
  });
}
