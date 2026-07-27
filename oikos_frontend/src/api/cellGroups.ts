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

export type CellMemberSource = "existing_member" | "first_timer";
export type CellMemberStatus = "active" | "at_risk" | "critical" | "inactive";

export interface CellMembership {
  id: number;
  cell_group: CellGroup;
  started_at: string;
  retention_started_at: string;
  is_retained: boolean;
  retained_at: string | null;
}

export interface CellMember {
  id: number;
  name: string;
  phone: string;
  source: CellMemberSource;
  show_first_timer_badge: boolean;
  first_timer_reference: string | null;
  joined_date: string;
  status: CellMemberStatus;
  status_updated_at: string;
  current_membership: CellMembership | null;
}

export interface CreateCellMemberInput {
  name: string;
  phone?: string;
}

export interface AssignmentResult {
  member: CellMember;
  assigned: boolean;
  reassigned: boolean;
  retention_restarted: boolean;
  capacity_warning: string | null;
}

export interface TransferResult {
  members: CellMember[];
  transferred_count: number;
  retention_restarted_references: string[];
  capacity_warning: string | null;
}

export interface AttendanceRecord {
  membership_id: number;
  member_id: number;
  member_name: string;
  member_status: CellMemberStatus;
  member_source: CellMemberSource;
  present: boolean | null;
}

export interface AttendanceSnapshot {
  id: number | null;
  cell_group_id: number;
  meeting_date: string;
  submitted: boolean;
  first_submitted_at: string | null;
  updated_at: string | null;
  editable_until: string | null;
  is_editable: boolean;
  records: AttendanceRecord[];
}

export interface SubmitAttendanceInput {
  meeting_date: string;
  present_member_ids: number[];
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

export async function assignCellGroupLeader(
  cellGroupId: number,
  leaderId: number,
) {
  const response = await apiClient.post<CellGroup>(
    `/cellgroups/${cellGroupId}/assign-leader/`,
    { leader_id: leaderId },
  );
  return response.data;
}

export async function assignCellGroupAreaLeader(
  cellGroupId: number,
  areaLeaderId: number,
) {
  const response = await apiClient.post<CellGroup>(
    `/cellgroups/${cellGroupId}/assign-area-leader/`,
    { area_leader_id: areaLeaderId },
  );
  return response.data;
}

export async function getCellGroup(cellGroupId: number) {
  const response = await apiClient.get<CellGroup>(
    `/cellgroups/${cellGroupId}/`,
  );
  return response.data;
}

export async function listCellMembers(cellGroupId: number) {
  const response = await apiClient.get<CellMember[]>(
    `/cellgroups/${cellGroupId}/members/`,
  );
  return response.data;
}

export async function createCellMember(
  cellGroupId: number,
  input: CreateCellMemberInput,
) {
  const response = await apiClient.post<CellMember>(
    `/cellgroups/${cellGroupId}/members/`,
    input,
  );
  return response.data;
}

export async function assignFirstTimer(
  cellGroupId: number,
  firstTimerReference: string,
) {
  const response = await apiClient.post<AssignmentResult>(
    `/cellgroups/${cellGroupId}/assign-first-timer/`,
    { first_timer_reference: firstTimerReference },
  );
  return response.data;
}

export async function updateCellMemberStatus(
  memberId: number,
  status: Extract<CellMemberStatus, "active" | "inactive">,
) {
  const response = await apiClient.patch<CellMember>(
    `/cellmembers/${memberId}/status/`,
    { status },
  );
  return response.data;
}

export async function transferCellMembers(
  targetCellGroupId: number,
  memberIds: number[],
) {
  const response = await apiClient.post<TransferResult>(
    `/cellgroups/${targetCellGroupId}/transfer-members/`,
    { member_ids: memberIds },
  );
  return response.data;
}

export async function getCellGroupAttendance(
  cellGroupId: number,
  meetingDate: string,
) {
  const response = await apiClient.get<AttendanceSnapshot>(
    `/cellgroups/${cellGroupId}/attendance/`,
    { params: { date: meetingDate } },
  );
  return response.data;
}

export async function submitCellGroupAttendance(
  cellGroupId: number,
  input: SubmitAttendanceInput,
) {
  const response = await apiClient.post<AttendanceSnapshot>(
    `/cellgroups/${cellGroupId}/attendance/`,
    input,
  );
  return response.data;
}
