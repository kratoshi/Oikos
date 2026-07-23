import type { UserRole } from "./auth";
import { apiClient } from "./client";

export type MeetingDay =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

export interface CellLeaderSummary {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
}

export interface LeadershipOption extends CellLeaderSummary {
  role: Extract<UserRole, "area_leader" | "cell_leader">;
}

export interface CellGroup {
  id: number;
  name: string;
  leader: CellLeaderSummary;
  area_leader: CellLeaderSummary | null;
  meeting_day: MeetingDay;
  meeting_time: string;
  location: string;
  capacity: number | null;
  current_member_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface CreateCellGroupInput {
  name: string;
  leader_id: number;
  area_leader_id?: number | null;
  meeting_day: MeetingDay;
  meeting_time: string;
  location: string;
  capacity?: number | null;
}

export async function listCellGroups() {
  const response = await apiClient.get<CellGroup[]>("/cellgroups/");
  return response.data;
}

export async function listLeadershipOptions() {
  const response = await apiClient.get<LeadershipOption[]>(
    "/cellgroups/leadership-options/",
  );
  return response.data;
}

export async function createCellGroup(input: CreateCellGroupInput) {
  const response = await apiClient.post<CellGroup>("/cellgroups/", input);
  return response.data;
}
