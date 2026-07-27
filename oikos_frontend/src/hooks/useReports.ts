import { useQuery } from "@tanstack/react-query";

import { getReportSummary } from "../api/reports";

export const reportKeys = {
  all: ["reports"] as const,
  summary: () => [...reportKeys.all, "summary"] as const,
};

export function useReportSummary() {
  return useQuery({
    queryKey: reportKeys.summary(),
    queryFn: getReportSummary,
  });
}
