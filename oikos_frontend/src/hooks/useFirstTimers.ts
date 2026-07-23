import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  createFirstTimer,
  type CreateFirstTimerInput,
} from "../api/firstTimers";

export const firstTimerKeys = {
  all: ["first-timers"] as const,
};

export function useCreateFirstTimer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateFirstTimerInput) => createFirstTimer(input),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: firstTimerKeys.all }),
  });
}
