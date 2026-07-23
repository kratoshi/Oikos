import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  createCellGroup,
  listCellGroups,
  listLeadershipOptions,
  type CellGroup,
  type CreateCellGroupInput,
} from "../api/cellGroups";

export const cellGroupKeys = {
  all: ["cell-groups"] as const,
  list: () => [...cellGroupKeys.all, "list"] as const,
  leadershipOptions: () =>
    [...cellGroupKeys.all, "leadership-options"] as const,
};

export function useCellGroups() {
  return useQuery({
    queryKey: cellGroupKeys.list(),
    queryFn: listCellGroups,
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
