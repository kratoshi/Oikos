import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";

import { reportSummary } from "../test/reportSummary";
import { apiClient } from "./client";
import { getReportSummary } from "./reports";

function response<T>(
  config: InternalAxiosRequestConfig,
  data: T,
): AxiosResponse<T> {
  return {
    data,
    status: 200,
    statusText: "OK",
    headers: {},
    config,
  };
}

const originalAdapter = apiClient.defaults.adapter;

describe("reporting API", () => {
  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
  });

  it("loads the authenticated user's server-scoped summary", async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      response(config, reportSummary),
    );
    apiClient.defaults.adapter = adapter;

    await expect(getReportSummary()).resolves.toEqual(reportSummary);
    expect(adapter).toHaveBeenCalledOnce();
    expect(adapter.mock.calls[0][0].method).toBe("get");
    expect(adapter.mock.calls[0][0].url).toBe("/reports/summary/");
  });
});
