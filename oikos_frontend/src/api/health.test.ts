import type { AxiosResponse } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "./client";
import { getHealth, type HealthResponse } from "./health";

vi.mock("./client", () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

describe("getHealth", () => {
  beforeEach(() => {
    vi.mocked(apiClient.get).mockResolvedValue({
      data: { status: "ok" },
    } as AxiosResponse<HealthResponse>);
  });

  it("requests the backend health endpoint and returns its payload", async () => {
    await expect(getHealth()).resolves.toEqual({ status: "ok" });
    expect(apiClient.get).toHaveBeenCalledWith("/health/");
  });
});

