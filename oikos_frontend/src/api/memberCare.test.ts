import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "./client";
import {
  createCareCheckIn,
  deleteCareCheckIn,
  getFirstTimerCellActivity,
  getMemberActivity,
  updateCareCheckIn,
} from "./memberCare";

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

describe("member care API", () => {
  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
  });

  it("loads general and first-timer activity from scoped endpoints", async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      response(config, {}),
    );
    apiClient.defaults.adapter = adapter;

    await getMemberActivity(11);
    await getFirstTimerCellActivity(
      "a6f81731-2288-4e4b-8ab4-ab68bcd9c347",
    );

    expect(
      adapter.mock.calls.map(([config]) => [config.method, config.url]),
    ).toEqual([
      ["get", "/cellmembers/11/activity/"],
      [
        "get",
        "/firsttimers/a6f81731-2288-4e4b-8ab4-ab68bcd9c347/cell-activity/",
      ],
    ]);
  });

  it("creates, edits, and deletes welfare check-ins", async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      response(config, {}),
    );
    apiClient.defaults.adapter = adapter;
    const input = {
      check_in_date: "2026-07-27",
      notes: "Member is doing well.",
    };

    await createCareCheckIn(11, input);
    await updateCareCheckIn(11, 41, input);
    await deleteCareCheckIn(11, 41);

    expect(
      adapter.mock.calls.map(([config]) => [
        config.method,
        config.url,
        config.data ? JSON.parse(config.data as string) : undefined,
      ]),
    ).toEqual([
      ["post", "/cellmembers/11/checkins/", input],
      ["patch", "/cellmembers/11/checkins/41/", input],
      ["delete", "/cellmembers/11/checkins/41/", undefined],
    ]);
  });
});
