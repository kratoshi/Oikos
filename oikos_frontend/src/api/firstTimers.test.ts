import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "./client";
import {
  createFirstTimer,
  type CreateFirstTimerInput,
  type CreateFirstTimerResponse,
} from "./firstTimers";

function response<T>(config: InternalAxiosRequestConfig, data: T): AxiosResponse<T> {
  return {
    data,
    status: 201,
    statusText: "Created",
    headers: {},
    config,
  };
}

const originalAdapter = apiClient.defaults.adapter;

describe("first-timer API", () => {
  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
  });

  it("posts only the supplied intake fields to the public create endpoint", async () => {
    const result: CreateFirstTimerResponse = {
      message: "First-timer details submitted successfully.",
      reference: "a6f81731-2288-4e4b-8ab4-ab68bcd9c347",
    };
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      response(config, result),
    );
    apiClient.defaults.adapter = adapter;
    const input: CreateFirstTimerInput = {
      name: "Ada Visitor",
      phone: "08012345678",
      email: "ada@example.org",
      address: "1 Oikos Way",
      service_date: "2026-07-20",
      how_heard: "A friend",
      invited_by: "Grace",
    };

    await expect(createFirstTimer(input)).resolves.toEqual(result);

    expect(adapter).toHaveBeenCalledOnce();
    const config = adapter.mock.calls[0][0];
    expect(config.method).toBe("post");
    expect(config.url).toBe("/firsttimers/");
    expect(JSON.parse(config.data as string)).toEqual(input);
  });
});
