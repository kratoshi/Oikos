import { apiClient } from "./client";
import type {
  CellGroup,
  CellMemberSource,
  CellMemberStatus,
  CellMembership,
  CellLeaderSummary,
} from "./cellGroups";

export interface ActivityMember {
  id: number;
  name: string;
  phone: string;
  source: CellMemberSource;
}

export interface ActivityAttendance {
  id: number;
  membership_id: number;
  cell_group: CellGroup;
  meeting_date: string;
  meeting_at: string;
  present: boolean;
}

export interface ActivityStatusTransition {
  id: number;
  old_status: CellMemberStatus;
  new_status: CellMemberStatus;
  source: "attendance" | "manual";
  changed_at: string;
  changed_by: CellLeaderSummary | null;
  cell_group: CellGroup | null;
}

export interface CareCheckIn {
  id: number;
  membership_id: number;
  cell_group: CellGroup;
  checked_in_by: CellLeaderSummary;
  check_in_date: string;
  notes: string;
  member_status_at_time: CellMemberStatus;
  created_at: string;
  updated_at: string;
  can_edit: boolean;
  can_delete: boolean;
}

export interface MemberActivity {
  member: ActivityMember;
  current_membership: CellMembership | null;
  current_status: CellMemberStatus;
  is_retained: boolean;
  retained_at: string | null;
  attendance: ActivityAttendance[];
  status_transitions: ActivityStatusTransition[];
  check_ins: CareCheckIn[];
}

export interface FirstTimerCellActivity {
  first_timer_reference: string;
  member: ActivityMember;
  current_cell: CellGroup | null;
  current_status: CellMemberStatus | null;
  is_retained: boolean;
  retained_at: string | null;
  limited_to_first_four_meetings: boolean;
  window_closed: boolean;
  attendance: ActivityAttendance[];
  status_transitions: ActivityStatusTransition[];
  check_ins: CareCheckIn[];
}

export interface CareCheckInInput {
  check_in_date: string;
  notes: string;
}

export async function getMemberActivity(memberId: number) {
  const response = await apiClient.get<MemberActivity>(
    `/cellmembers/${memberId}/activity/`,
  );
  return response.data;
}

export async function getFirstTimerCellActivity(reference: string) {
  const response = await apiClient.get<FirstTimerCellActivity>(
    `/firsttimers/${reference}/cell-activity/`,
  );
  return response.data;
}

export async function createCareCheckIn(
  memberId: number,
  input: CareCheckInInput,
) {
  const response = await apiClient.post<CareCheckIn>(
    `/cellmembers/${memberId}/checkins/`,
    input,
  );
  return response.data;
}

export async function updateCareCheckIn(
  memberId: number,
  checkInId: number,
  input: CareCheckInInput,
) {
  const response = await apiClient.patch<CareCheckIn>(
    `/cellmembers/${memberId}/checkins/${checkInId}/`,
    input,
  );
  return response.data;
}

export async function deleteCareCheckIn(
  memberId: number,
  checkInId: number,
) {
  await apiClient.delete(
    `/cellmembers/${memberId}/checkins/${checkInId}/`,
  );
}
