import {
  AxiosError,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { tokenStorage } from "../auth/tokenStorage";
import {
  apiClient,
  onAuthenticationFailure,
  tokenRefreshClient,
} from "./client";

function response<T>(config: InternalAxiosRequestConfig, data: T): AxiosResponse<T> {
  return {
    data,
    status: 200,
    statusText: "OK",
    headers: {},
    config,
  };
}

function unauthorized(config: InternalAxiosRequestConfig) {
  return new AxiosError(
    "Unauthorized",
    "ERR_BAD_REQUEST",
    config,
    undefined,
    {
      ...response(config, { detail: "Unauthorized" }),
      status: 401,
      statusText: "Unauthorized",
    },
  );
}

const originalApiAdapter = apiClient.defaults.adapter;
const originalRefreshAdapter = tokenRefreshClient.defaults.adapter;

describe("authenticated API client", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalApiAdapter;
    tokenRefreshClient.defaults.adapter = originalRefreshAdapter;
  });

  it("attaches the stored access token", async () => {
    tokenStorage.setTokens({ access: "access-token", refresh: "refresh-token" });
    apiClient.defaults.adapter = vi.fn(async (config) =>
      response(config, { authorization: config.headers.get("Authorization") }),
    );

    const result = await apiClient.get<{ authorization: string }>("/protected/");

    expect(result.data.authorization).toBe("Bearer access-token");
  });

  it("refreshes once and retries a protected request after a 401", async () => {
    tokenStorage.setTokens({ access: "expired-access", refresh: "valid-refresh" });
    let requestCount = 0;
    apiClient.defaults.adapter = vi.fn(async (config) => {
      requestCount += 1;
      if (requestCount === 1) throw unauthorized(config);
      return response(config, { authorization: config.headers.get("Authorization") });
    });
    tokenRefreshClient.defaults.adapter = vi.fn(async (config) =>
      response(config, { access: "fresh-access" }),
    );

    const result = await apiClient.get<{ authorization: string }>("/protected/");

    expect(result.data.authorization).toBe("Bearer fresh-access");
    expect(tokenStorage.getAccessToken()).toBe("fresh-access");
    expect(tokenStorage.getRefreshToken()).toBe("valid-refresh");
    expect(tokenRefreshClient.defaults.adapter).toHaveBeenCalledOnce();
  });

  it("clears the session and reports authentication failure when refresh fails", async () => {
    tokenStorage.setTokens({ access: "expired-access", refresh: "invalid-refresh" });
    apiClient.defaults.adapter = vi.fn(async (config) => {
      throw unauthorized(config);
    });
    tokenRefreshClient.defaults.adapter = vi.fn(async (config) => {
      throw unauthorized(config);
    });
    const failureHandler = vi.fn();
    const unsubscribe = onAuthenticationFailure(failureHandler);

    await expect(apiClient.get("/protected/")).rejects.toBeInstanceOf(AxiosError);

    expect(tokenStorage.hasSession()).toBe(false);
    expect(failureHandler).toHaveBeenCalledOnce();
    unsubscribe();
  });

  it("ends an access-only session after a protected request returns 401", async () => {
    tokenStorage.setAccessToken("expired-access");
    apiClient.defaults.adapter = vi.fn(async (config) => {
      throw unauthorized(config);
    });
    tokenRefreshClient.defaults.adapter = vi.fn(async (config) =>
      response(config, { access: "unused" }),
    );
    const failureHandler = vi.fn();
    const unsubscribe = onAuthenticationFailure(failureHandler);

    await expect(apiClient.get("/protected/")).rejects.toBeInstanceOf(AxiosError);

    expect(tokenStorage.hasSession()).toBe(false);
    expect(failureHandler).toHaveBeenCalledOnce();
    expect(tokenRefreshClient.defaults.adapter).not.toHaveBeenCalled();
    unsubscribe();
  });

  it("does not attempt refresh for a failed login request", async () => {
    tokenStorage.setTokens({ access: "old-access", refresh: "refresh-token" });
    apiClient.defaults.adapter = vi.fn(async (config) => {
      throw unauthorized(config);
    });
    tokenRefreshClient.defaults.adapter = vi.fn(async (config) =>
      response(config, { access: "unused" }),
    );

    await expect(
      apiClient.post("/auth/login/", { username: "wrong", password: "wrong" }),
    ).rejects.toBeInstanceOf(AxiosError);

    expect(tokenRefreshClient.defaults.adapter).not.toHaveBeenCalled();
  });
});
