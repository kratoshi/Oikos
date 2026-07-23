import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "./client";
import {
  createCellGroup,
  listCellGroups,
  listLeadershipOptions,
  type CellGroup,
  type CreateCellGroupInput,
} from "./cellGroups";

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

describe("Cell Group API", () => {
  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
  });

  it("uses the directory and scoped leadership-option endpoints", async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      response(config, []),
    );
    apiClient.defaults.adapter = adapter;

    await listCellGroups();
    await listLeadershipOptions();

    expect(
      adapter.mock.calls.map(([config]) => [config.method, config.url]),
    ).toEqual([
      ["get", "/cellgroups/"],
      ["get", "/cellgroups/leadership-options/"],
    ]);
  });

  it("posts only the Cell Group creation fields", async () => {
    const created = { id: 7, name: "Grace Cell" } as CellGroup;
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      response(config, created),
    );
    apiClient.defaults.adapter = adapter;
    const input: CreateCellGroupInput = {
      name: "Grace Cell",
      leader_id: 12,
      area_leader_id: 10,
      meeting_day: "saturday",
      meeting_time: "17:00",
      location: "1 Oikos Way",
      capacity: 20,
    };

    await expect(createCellGroup(input)).resolves.toEqual(created);

    const config = adapter.mock.calls[0][0];
    expect(config.method).toBe("post");
    expect(config.url).toBe("/cellgroups/");
    expect(JSON.parse(config.data as string)).toEqual(input);
  });
});
