import type { UserRole } from "./auth";
import type { CellMemberStatus } from "./cellGroups";
import type { FollowUpStage } from "./firstTimers";
import { apiClient } from "./client";

export interface ReportRate {
  numerator: number;
  denominator: number;
  percentage: number | null;
}

export interface ReportingPeriods {
  timezone: string;
  as_of: string;
  week_start: string;
  week_end: string;
  four_week_start: string;
  welfare_window_start: string;
  current_month_start: string;
  previous_month_start: string;
}

export interface ReportScope {
  role: UserRole;
  level:
    | "church"
    | "area"
    | "cell_leader"
    | "first_timer_ministry"
    | "pipeline";
  cell_group_ids: number[];
}

export interface FunnelStageMetric {
  stage: FollowUpStage;
  label: string;
  count: number;
}

export interface FirstTimerReportMetrics {
  this_month_count: number;
  previous_month_count: number;
  funnel: FunnelStageMetric[];
  overdue_follow_ups: number;
  conversion?: {
    monthly: {
      current: ReportRate;
      previous: ReportRate;
      change_percentage_points: number | null;
    };
    all_time: ReportRate;
  };
  retention?: ReportRate;
}

export interface ReportCellSummary {
  id: number;
  name: string;
}

export interface StatusChangeEvent {
  id: number;
  member_id: number;
  member_name: string;
  old_status: CellMemberStatus;
  new_status: CellMemberStatus;
  changed_at: string;
  cell_group: ReportCellSummary;
}

export interface CellComparisonMetric {
  id: number;
  name: string;
  current_member_count: number;
  weekly_attendance: ReportRate;
  trailing_four_week_attendance: ReportRate;
  at_risk_count: number;
  critical_count: number;
  welfare_check_in_completion: ReportRate;
}

export interface NeedsAttentionMember {
  member_id: number;
  member_name: string;
  status: Extract<CellMemberStatus, "at_risk" | "critical">;
  cell_group: ReportCellSummary;
  last_check_in_date: string | null;
  days_since_last_check_in: number | null;
}

export interface CellMinistryReportMetrics {
  current_status: {
    at_risk: number;
    critical: number;
  };
  attendance: {
    weekly: ReportRate;
    trailing_four_weeks: ReportRate;
  };
  welfare_check_in_completion: ReportRate;
  status_changes: {
    newly_at_risk: StatusChangeEvent[];
    newly_critical: StatusChangeEvent[];
    recovered_to_active: StatusChangeEvent[];
  };
  cells: CellComparisonMetric[];
  needs_attention: NeedsAttentionMember[];
}

export interface ReportSummary {
  generated_at: string;
  periods: ReportingPeriods;
  scope: ReportScope;
  first_timers: FirstTimerReportMetrics;
  cell_ministry?: CellMinistryReportMetrics;
}

export async function getReportSummary() {
  const response = await apiClient.get<ReportSummary>("/reports/summary/");
  return response.data;
}
