import { apiClient } from "./client";
import type { CellGroup } from "./cellGroups";

export type FollowUpStage =
  | "new"
  | "contacted"
  | "visited_called"
  | "assigned"
  | "integrated"
  | "inactive";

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

export interface FollowUpNote {
  id: number;
  body: string;
  authored_by: {
    id: number;
    username: string;
  };
  created_at: string;
}

export interface FollowUpSummary {
  id: number;
  stage: FollowUpStage;
  stage_display: string;
  stage_changed_at: string;
  days_in_stage: number;
  overdue: boolean;
  updated_at: string;
}

export interface FollowUpDetail extends FollowUpSummary {
  notes: FollowUpNote[];
}

export interface FirstTimerSummary {
  reference: string;
  name: string;
  phone: string;
  email: string;
  service_date: string;
  cell_group?: CellGroup | null;
  follow_up: FollowUpSummary;
}

export interface FirstTimerDetail extends Omit<FirstTimerSummary, "follow_up"> {
  address: string;
  how_heard: string;
  invited_by: string;
  created_by: {
    id: number;
    username: string;
  } | null;
  intake_source: "public_usher" | "authenticated_staff";
  created_at: string;
  updated_at: string;
  follow_up: FollowUpDetail;
}

export interface PaginatedFirstTimers {
  count: number;
  next: string | null;
  previous: string | null;
  results: FirstTimerSummary[];
}

export interface FirstTimerListFilters {
  serviceDateFrom?: string;
  serviceDateTo?: string;
  overdue?: boolean;
  cellGroupId?: number;
}

export async function createFirstTimer(input: CreateFirstTimerInput) {
  const response = await apiClient.post<CreateFirstTimerResponse>(
    "/firsttimers/",
    input,
  );
  return response.data;
}

export async function listFirstTimers(
  filters: FirstTimerListFilters = {},
  page = 1,
) {
  const response = await apiClient.get<PaginatedFirstTimers>("/firsttimers/", {
    params: {
      page,
      page_size: 100,
      service_date_from: filters.serviceDateFrom || undefined,
      service_date_to: filters.serviceDateTo || undefined,
      overdue: filters.overdue,
      cell_group_id: filters.cellGroupId,
    },
  });
  return response.data;
}

export async function getFirstTimer(reference: string) {
  const response = await apiClient.get<FirstTimerDetail>(
    `/firsttimers/${reference}/`,
  );
  return response.data;
}

export async function updateFollowUpStage(
  followUpId: number,
  stage: FollowUpStage,
) {
  const response = await apiClient.patch<FollowUpDetail>(
    `/followup/${followUpId}/`,
    { stage },
  );
  return response.data;
}

export async function addFollowUpNote(followUpId: number, body: string) {
  const response = await apiClient.post<FollowUpNote>(
    `/followup/${followUpId}/notes/`,
    { body },
  );
  return response.data;
}

export async function integrateFirstTimer(reference: string) {
  const response = await apiClient.post<FirstTimerDetail>(
    `/firsttimers/${reference}/integrate/`,
  );
  return response.data;
}
