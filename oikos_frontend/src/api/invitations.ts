import axios from "axios";

import type { UserRole } from "./auth";
import { apiClient } from "./client";

const apiBaseUrl = import.meta.env.VITE_API_URL || "/api";

export const publicApiClient = axios.create({
  baseURL: apiBaseUrl,
  headers: { "Content-Type": "application/json" },
  timeout: 10_000,
});

export type InvitationRole = Exclude<UserRole, "admin">;
export type InvitationStatus = "pending" | "accepted" | "revoked" | "expired";
export type InvalidInvitationStatus = Exclude<InvitationStatus, "pending"> | "invalid";

export interface UserInvitation {
  id: number;
  email: string;
  role: InvitationRole;
  invited_by: { id: number; username: string };
  status: InvitationStatus;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
}

export interface CreateInvitationInput {
  email: string;
  role: InvitationRole;
}

export type InvitationValidation =
  | {
      valid: true;
      status: "pending";
      email: string;
      role: InvitationRole;
      expires_at: string;
    }
  | { valid: false; status: InvalidInvitationStatus };

export interface AcceptInvitationInput {
  token: string;
  first_name: string;
  last_name: string;
  username: string;
  password: string;
  password_confirm: string;
}

export async function listInvitations() {
  const response = await apiClient.get<UserInvitation[]>("/user-invitations/");
  return response.data;
}

export async function createInvitation(input: CreateInvitationInput) {
  const response = await apiClient.post<UserInvitation>("/user-invitations/", input);
  return response.data;
}

export async function resendInvitation(invitationId: number) {
  const response = await apiClient.post<UserInvitation>(
    `/user-invitations/${invitationId}/resend/`,
  );
  return response.data;
}

export async function revokeInvitation(invitationId: number) {
  const response = await apiClient.post<UserInvitation>(
    `/user-invitations/${invitationId}/revoke/`,
  );
  return response.data;
}

export async function validateInvitation(token: string) {
  const response = await publicApiClient.get<InvitationValidation>(
    "/user-invitations/validate/",
    { params: { token } },
  );
  return response.data;
}

export async function acceptInvitation(input: AcceptInvitationInput) {
  const response = await publicApiClient.post<{ detail: string }>(
    "/user-invitations/accept/",
    input,
  );
  return response.data;
}
