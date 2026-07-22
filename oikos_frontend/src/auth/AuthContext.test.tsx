import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getCurrentUser, login as requestLogin, type CurrentUser } from "../api/auth";
import { AuthProvider, useAuth } from "./AuthContext";
import { tokenStorage } from "./tokenStorage";

vi.mock("../api/auth", () => ({
  getCurrentUser: vi.fn(),
  login: vi.fn(),
}));

const mockedGetCurrentUser = vi.mocked(getCurrentUser);
const mockedRequestLogin = vi.mocked(requestLogin);
const currentUser: CurrentUser = {
  id: 7,
  username: "coordinator",
  email: "coordinator@example.org",
  first_name: "Cora",
  last_name: "Coordinator",
  role: "coordinator",
};

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    );
  };
}

describe("AuthProvider", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockedGetCurrentUser.mockReset();
    mockedRequestLogin.mockReset();
  });

  it("starts unauthenticated when no stored session exists", async () => {
    const queryClient = new QueryClient();
    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.status).toBe("unauthenticated"));
    expect(mockedGetCurrentUser).not.toHaveBeenCalled();
  });

  it("restores the current user from a stored session", async () => {
    tokenStorage.setTokens({ access: "stored-access", refresh: "stored-refresh" });
    mockedGetCurrentUser.mockResolvedValue(currentUser);
    const queryClient = new QueryClient();
    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.status).toBe("authenticated"));
    expect(result.current.user).toEqual(currentUser);
  });

  it("logs in, stores tokens, and loads the current user", async () => {
    mockedRequestLogin.mockResolvedValue({ access: "new-access", refresh: "new-refresh" });
    mockedGetCurrentUser.mockResolvedValue(currentUser);
    const queryClient = new QueryClient();
    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(queryClient),
    });
    await waitFor(() => expect(result.current.status).toBe("unauthenticated"));

    const loginResult = await act(() =>
      result.current.login({ username: "coordinator", password: "ValidPass123!" }),
    );

    expect(loginResult).toEqual({ ok: true, user: currentUser });
    expect(tokenStorage.getAccessToken()).toBe("new-access");
    expect(tokenStorage.getRefreshToken()).toBe("new-refresh");
    expect(result.current.user).toEqual(currentUser);
    expect(result.current.status).toBe("authenticated");
  });

  it("returns a failed result and keeps the session clear when login fails", async () => {
    const loginError = new Error("Invalid credentials");
    mockedRequestLogin.mockRejectedValue(loginError);
    const queryClient = new QueryClient();
    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(queryClient),
    });
    await waitFor(() => expect(result.current.status).toBe("unauthenticated"));

    const loginResult = await act(() =>
      result.current.login({ username: "wrong", password: "wrong" }),
    );

    expect(loginResult).toEqual({ ok: false, error: loginError });
    expect(tokenStorage.hasSession()).toBe(false);
    expect(result.current.status).toBe("unauthenticated");
  });

  it("clears tokens, user state, and cached API data on logout", async () => {
    tokenStorage.setTokens({ access: "stored-access", refresh: "stored-refresh" });
    mockedGetCurrentUser.mockResolvedValue(currentUser);
    const queryClient = new QueryClient();
    queryClient.setQueryData(["private"], { sensitive: true });
    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(queryClient),
    });
    await waitFor(() => expect(result.current.status).toBe("authenticated"));

    act(() => result.current.logout());

    expect(tokenStorage.hasSession()).toBe(false);
    expect(result.current.user).toBeNull();
    expect(result.current.status).toBe("unauthenticated");
    expect(queryClient.getQueryData(["private"])).toBeUndefined();
  });

  it("clears an invalid stored session", async () => {
    tokenStorage.setTokens({ access: "expired", refresh: "invalid" });
    mockedGetCurrentUser.mockRejectedValue(new Error("Unauthorized"));
    const queryClient = new QueryClient();
    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.status).toBe("unauthenticated"));
    expect(tokenStorage.hasSession()).toBe(false);
  });
});
