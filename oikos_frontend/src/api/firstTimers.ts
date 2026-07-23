import { apiClient } from "./client";

export interface CreateFirstTimerInput {
  name: string;
  phone: string;
  email?: string;
  address?: string;
  service_date?: string;
  how_heard?: string;
  invited_by?: string;
}

export interface CreateFirstTimerResponse {
  message: string;
  reference: string;
}

export async function createFirstTimer(input: CreateFirstTimerInput) {
  const response = await apiClient.post<CreateFirstTimerResponse>(
    "/firsttimers/",
    input,
  );
  return response.data;
}
