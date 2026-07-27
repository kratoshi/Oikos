import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getReportSummary } from "../api/reports";
import { reportSummary } from "../test/reportSummary";
import { reportKeys, useReportSummary } from "./useReports";

vi.mock("../api/reports", async (importOriginal) => {
  const original = await importOriginal<typeof import("../api/reports")>();
  return {
    ...original,
    getReportSummary: vi.fn(),
  };
});

const mockedGetSummary = vi.mocked(getReportSummary);

describe("reporting hooks", () => {
  beforeEach(() => {
    mockedGetSummary.mockReset();
  });

  it("loads and caches the server-scoped summary under a stable key", async () => {
    mockedGetSummary.mockResolvedValue(reportSummary);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    function Wrapper({ children }: PropsWithChildren) {
      return (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      );
    }

    const { result } = renderHook(() => useReportSummary(), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(reportSummary);
    expect(queryClient.getQueryData(reportKeys.summary())).toEqual(
      reportSummary,
    );
    expect(mockedGetSummary).toHaveBeenCalledOnce();
  });
});
