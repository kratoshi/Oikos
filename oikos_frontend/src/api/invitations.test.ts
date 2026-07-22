import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  acceptInvitation,
  createInvitation,
  listInvitations,
  publicApiClient,
  resendInvitation,
  revokeInvitation,
  validateInvitation,
  type UserInvitation,
} from "./invitations";
import { apiClient } from "./client";

function response<T>(config: InternalAxiosRequestConfig, data: T): AxiosResponse<T> {
  return { data, status: 200, statusText: "OK", headers: {}, config };
}

const invitation: UserInvitation = {
  id: 4,
  email: "leader@example.org",
  role: "cell_leader",
  invited_by: { id: 1, username: "admin" },
  status: "pending",
  created_at: "2026-07-20T10:00:00Z",
  expires_at: "2026-07-27T10:00:00Z",
  accepted_at: null,
};

const originalApiAdapter = apiClient.defaults.adapter;
const originalPublicAdapter = publicApiClient.defaults.adapter;

describe("invitation API", () => {
  afterEach(() => {
    apiClient.defaults.adapter = originalApiAdapter;
    publicApiClient.defaults.adapter = originalPublicAdapter;
  });

  it("uses protected endpoints for invitation management", async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      response(config, config.method === "get" ? [invitation] : invitation),
    );
    apiClient.defaults.adapter = adapter;

    await listInvitations();
    await createInvitation({ email: "leader@example.org", role: "cell_leader" });
    await resendInvitation(4);
    await revokeInvitation(4);

    expect(adapter.mock.calls.map(([config]) => [config.method, config.url])).toEqual([
      ["get", "/user-invitations/"],
      ["post", "/user-invitations/"],
      ["post", "/user-invitations/4/resend/"],
      ["post", "/user-invitations/4/revoke/"],
    ]);
    expect(JSON.parse(adapter.mock.calls[1][0].data as string)).toEqual({
      email: "leader@example.org",
      role: "cell_leader",
    });
  });

  it("uses the token-free public client for validation and acceptance", async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      response(
        config,
        config.method === "get"
          ? {
              valid: true,
              status: "pending",
              email: "leader@example.org",
              role: "cell_leader",
              expires_at: "2026-07-27T10:00:00Z",
            }
          : { detail: "Invitation accepted. You can now log in." },
      ),
    );
    publicApiClient.defaults.adapter = adapter;

    await validateInvitation("raw-token");
    await acceptInvitation({
      token: "raw-token",
      first_name: "Ada",
      last_name: "Leader",
      username: "ada-leader",
      password: "ValidPass123!",
      password_confirm: "ValidPass123!",
    });

    expect(adapter.mock.calls[0][0].url).toBe("/user-invitations/validate/");
    expect(adapter.mock.calls[0][0].params).toEqual({ token: "raw-token" });
    expect(adapter.mock.calls[1][0].url).toBe("/user-invitations/accept/");
    expect(JSON.parse(adapter.mock.calls[1][0].data as string)).toMatchObject({
      token: "raw-token",
      username: "ada-leader",
    });
  });
});
