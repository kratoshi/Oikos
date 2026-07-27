import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "./client";
import {
  getNotifications,
  markNotificationRead,
} from "./notifications";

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

describe("notification API", () => {
  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
  });

  it("loads the current user's inbox and marks one notification read", async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      response(config, {}),
    );
    apiClient.defaults.adapter = adapter;

    await getNotifications();
    await markNotificationRead(41);

    expect(
      adapter.mock.calls.map(([config]) => [
        config.method,
        config.url,
        config.data ? JSON.parse(config.data as string) : undefined,
      ]),
    ).toEqual([
      ["get", "/notifications/", undefined],
      ["patch", "/notifications/41/", { is_read: true }],
    ]);
  });
});
