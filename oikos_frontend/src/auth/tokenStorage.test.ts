import { beforeEach, describe, expect, it } from "vitest";

import { tokenStorage } from "./tokenStorage";

describe("tokenStorage", () => {
  beforeEach(() => window.localStorage.clear());

  it("stores and restores both tokens", () => {
    tokenStorage.setTokens({ access: "access-token", refresh: "refresh-token" });

    expect(tokenStorage.getAccessToken()).toBe("access-token");
    expect(tokenStorage.getRefreshToken()).toBe("refresh-token");
    expect(tokenStorage.hasSession()).toBe(true);
  });

  it("updates only the access token after refresh", () => {
    tokenStorage.setTokens({ access: "old-access", refresh: "refresh-token" });

    tokenStorage.setAccessToken("new-access");

    expect(tokenStorage.getAccessToken()).toBe("new-access");
    expect(tokenStorage.getRefreshToken()).toBe("refresh-token");
  });

  it("clears the complete session", () => {
    tokenStorage.setTokens({ access: "access-token", refresh: "refresh-token" });

    tokenStorage.clear();

    expect(tokenStorage.getAccessToken()).toBeNull();
    expect(tokenStorage.getRefreshToken()).toBeNull();
    expect(tokenStorage.hasSession()).toBe(false);
  });
});
