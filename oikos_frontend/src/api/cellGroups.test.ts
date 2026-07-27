import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "./client";
import {
  assignCellGroupAreaLeader,
  assignCellGroupLeader,
  assignFirstTimer,
  createCellMember,
  createCellGroup,
  getCellGroup,
  getCellGroupAttendance,
  listCellGroups,
  listCellMembers,
  listLeadershipOptions,
  submitCellGroupAttendance,
  transferCellMembers,
  updateCellMemberStatus,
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

  it("uses the detail, roster, and direct-member endpoints", async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      response(config, {}),
    );
    apiClient.defaults.adapter = adapter;

    await getCellGroup(7);
    await listCellMembers(7);
    await createCellMember(7, { name: "Ada Member", phone: "0801" });

    expect(
      adapter.mock.calls.map(([config]) => [
        config.method,
        config.url,
        config.data ? JSON.parse(config.data as string) : undefined,
      ]),
    ).toEqual([
      ["get", "/cellgroups/7/", undefined],
      ["get", "/cellgroups/7/members/", undefined],
      [
        "post",
        "/cellgroups/7/members/",
        { name: "Ada Member", phone: "0801" },
      ],
    ]);
  });

  it("uses the assignment, status, and bulk-transfer contracts", async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      response(config, {}),
    );
    apiClient.defaults.adapter = adapter;

    await assignFirstTimer(7, "a6f81731-2288-4e4b-8ab4-ab68bcd9c347");
    await updateCellMemberStatus(14, "inactive");
    await transferCellMembers(9, [14, 15]);

    expect(
      adapter.mock.calls.map(([config]) => [
        config.method,
        config.url,
        JSON.parse(config.data as string),
      ]),
    ).toEqual([
      [
        "post",
        "/cellgroups/7/assign-first-timer/",
        {
          first_timer_reference:
            "a6f81731-2288-4e4b-8ab4-ab68bcd9c347",
        },
      ],
      ["patch", "/cellmembers/14/status/", { status: "inactive" }],
      [
        "post",
        "/cellgroups/9/transfer-members/",
        { member_ids: [14, 15] },
      ],
    ]);
  });

  it("posts leadership replacements to their dedicated endpoints", async () => {
    const updated = { id: 7, name: "Grace Cell" } as CellGroup;
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      response(config, updated),
    );
    apiClient.defaults.adapter = adapter;

    await expect(assignCellGroupLeader(7, 12)).resolves.toEqual(updated);
    await expect(assignCellGroupAreaLeader(7, 10)).resolves.toEqual(updated);

    expect(
      adapter.mock.calls.map(([config]) => [
        config.method,
        config.url,
        JSON.parse(config.data as string),
      ]),
    ).toEqual([
      ["post", "/cellgroups/7/assign-leader/", { leader_id: 12 }],
      [
        "post",
        "/cellgroups/7/assign-area-leader/",
        { area_leader_id: 10 },
      ],
    ]);
  });

  it("loads and submits a complete attendance snapshot", async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      response(config, {}),
    );
    apiClient.defaults.adapter = adapter;

    await getCellGroupAttendance(7, "2026-07-25");
    await submitCellGroupAttendance(7, {
      meeting_date: "2026-07-25",
      present_member_ids: [11, 12],
    });

    expect(adapter.mock.calls[0][0]).toMatchObject({
      method: "get",
      url: "/cellgroups/7/attendance/",
      params: { date: "2026-07-25" },
    });
    expect(adapter.mock.calls[1][0].method).toBe("post");
    expect(adapter.mock.calls[1][0].url).toBe(
      "/cellgroups/7/attendance/",
    );
    expect(JSON.parse(adapter.mock.calls[1][0].data as string)).toEqual({
      meeting_date: "2026-07-25",
      present_member_ids: [11, 12],
    });
  });
});
