import { isAxiosError } from "axios";

import { apiClient } from "./client";

export type UserRole =
  | "admin"
  | "coordinator"
  | "membership_lead"
  | "call_centre_member"
  | "area_leader"
  | "cell_leader";

export type UserCapability = "cell_leadership";

export interface CurrentUser {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  role: UserRole;
  capabilities?: UserCapability[];
}

export interface LoginCredentials {
  username: string;
  password: string;
}

export interface TokenPair {
  access: string;
  refresh: string;
}

export async function login(credentials: LoginCredentials) {
  const response = await apiClient.post<TokenPair>("/auth/login/", credentials);
  return response.data;
}

export async function getCurrentUser() {
  const response = await apiClient.get<CurrentUser>("/auth/me/");
  return response.data;
}

export function getLoginErrorMessage(error: unknown) {
  if (
    isAxiosError(error) &&
    (error.response?.status === 400 || error.response?.status === 401)
  ) {
    return "The username or password is incorrect.";
  }
  return "Oikos could not be reached. Please try again.";
}
