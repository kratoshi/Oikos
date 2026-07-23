import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "./client";
import {
  addFollowUpNote,
  createFirstTimer,
  getFirstTimer,
  integrateFirstTimer,
  listFirstTimers,
  updateFollowUpStage,
  type CreateFirstTimerInput,
  type CreateFirstTimerResponse,
  type FirstTimerDetail,
  type PaginatedFirstTimers,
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

  it("uses the protected list and UUID detail contracts", async () => {
    const listResult: PaginatedFirstTimers = {
      count: 0,
      next: null,
      previous: null,
      results: [],
    };
    const detail = {
      reference: "a6f81731-2288-4e4b-8ab4-ab68bcd9c347",
      name: "Ada Visitor",
      phone: "08012345678",
    } as FirstTimerDetail;
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      response(config, config.url?.endsWith("/") && config.url.includes(detail.reference)
        ? detail
        : listResult),
    );
    apiClient.defaults.adapter = adapter;

    await listFirstTimers(
      {
        serviceDateFrom: "2026-07-01",
        serviceDateTo: "2026-07-31",
        overdue: true,
        cellGroupId: 7,
      },
      2,
    );
    await getFirstTimer(detail.reference);

    expect(adapter.mock.calls[0][0].url).toBe("/firsttimers/");
    expect(adapter.mock.calls[0][0].params).toEqual({
      page: 2,
      page_size: 100,
      service_date_from: "2026-07-01",
      service_date_to: "2026-07-31",
      overdue: true,
      cell_group_id: 7,
    });
    expect(adapter.mock.calls[1][0].url).toBe(
      `/firsttimers/${detail.reference}/`,
    );
  });

  it("sends only stage and note fields to follow-up mutation endpoints", async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      response(config, {}),
    );
    apiClient.defaults.adapter = adapter;

    await updateFollowUpStage(14, "contacted");
    await addFollowUpNote(14, "Called and welcomed.");
    await integrateFirstTimer("a6f81731-2288-4e4b-8ab4-ab68bcd9c347");

    expect(
      adapter.mock.calls.map(([config]) => [
        config.method,
        config.url,
        config.data ? JSON.parse(config.data as string) : undefined,
      ]),
    ).toEqual([
      ["patch", "/followup/14/", { stage: "contacted" }],
      ["post", "/followup/14/notes/", { body: "Called and welcomed." }],
      [
        "post",
        "/firsttimers/a6f81731-2288-4e4b-8ab4-ab68bcd9c347/integrate/",
        undefined,
      ],
    ]);
  });
});
