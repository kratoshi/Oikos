import type { ReportSummary } from "../api/reports";

export const reportSummary: ReportSummary = {
  generated_at: "2026-07-29T12:00:00+01:00",
  periods: {
    timezone: "Africa/Lagos",
    as_of: "2026-07-29",
    week_start: "2026-07-27",
    week_end: "2026-08-02",
    four_week_start: "2026-07-06",
    welfare_window_start: "2026-07-16",
    current_month_start: "2026-07-01",
    previous_month_start: "2026-06-01",
  },
  scope: {
    role: "admin",
    level: "church",
    cell_group_ids: [7, 8],
  },
  first_timers: {
    this_month_count: 12,
    previous_month_count: 10,
    overdue_follow_ups: 3,
    funnel: [
      { stage: "new", label: "New", count: 5 },
      { stage: "contacted", label: "Contacted", count: 4 },
      {
        stage: "visited_called",
        label: "Visited/Called",
        count: 3,
      },
      { stage: "assigned", label: "Assigned", count: 3 },
      { stage: "integrated", label: "Integrated", count: 2 },
      { stage: "inactive", label: "Inactive/Lost", count: 1 },
    ],
    conversion: {
      monthly: {
        current: {
          numerator: 6,
          denominator: 12,
          percentage: 50,
        },
        previous: {
          numerator: 4,
          denominator: 10,
          percentage: 40,
        },
        change_percentage_points: 10,
      },
      all_time: {
        numerator: 30,
        denominator: 50,
        percentage: 60,
      },
    },
    retention: {
      numerator: 7,
      denominator: 10,
      percentage: 70,
    },
  },
  cell_ministry: {
    current_status: {
      at_risk: 2,
      critical: 1,
    },
    attendance: {
      weekly: {
        numerator: 15,
        denominator: 20,
        percentage: 75,
      },
      trailing_four_weeks: {
        numerator: 54,
        denominator: 80,
        percentage: 67.5,
      },
    },
    welfare_check_in_completion: {
      numerator: 2,
      denominator: 3,
      percentage: 66.7,
    },
    status_changes: {
      newly_at_risk: [
        {
          id: 1,
          member_id: 11,
          member_name: "Ada Member",
          old_status: "active",
          new_status: "at_risk",
          changed_at: "2026-07-28T10:00:00+01:00",
          cell_group: { id: 7, name: "Grace Cell" },
        },
      ],
      newly_critical: [
        {
          id: 2,
          member_id: 12,
          member_name: "Bola Member",
          old_status: "at_risk",
          new_status: "critical",
          changed_at: "2026-07-29T09:00:00+01:00",
          cell_group: { id: 8, name: "Hope Cell" },
        },
      ],
      recovered_to_active: [
        {
          id: 3,
          member_id: 13,
          member_name: "Chidi Member",
          old_status: "critical",
          new_status: "active",
          changed_at: "2026-07-29T11:00:00+01:00",
          cell_group: { id: 7, name: "Grace Cell" },
        },
      ],
    },
    cells: [
      {
        id: 7,
        name: "Grace Cell",
        current_member_count: 12,
        weekly_attendance: {
          numerator: 9,
          denominator: 12,
          percentage: 75,
        },
        trailing_four_week_attendance: {
          numerator: 34,
          denominator: 48,
          percentage: 70.8,
        },
        at_risk_count: 1,
        critical_count: 0,
        welfare_check_in_completion: {
          numerator: 1,
          denominator: 1,
          percentage: 100,
        },
      },
      {
        id: 8,
        name: "Hope Cell",
        current_member_count: 8,
        weekly_attendance: {
          numerator: 6,
          denominator: 8,
          percentage: 75,
        },
        trailing_four_week_attendance: {
          numerator: 20,
          denominator: 32,
          percentage: 62.5,
        },
        at_risk_count: 1,
        critical_count: 1,
        welfare_check_in_completion: {
          numerator: 1,
          denominator: 2,
          percentage: 50,
        },
      },
    ],
    needs_attention: [
      {
        member_id: 12,
        member_name: "Bola Member",
        status: "critical",
        cell_group: { id: 8, name: "Hope Cell" },
        last_check_in_date: null,
        days_since_last_check_in: null,
      },
      {
        member_id: 11,
        member_name: "Ada Member",
        status: "at_risk",
        cell_group: { id: 7, name: "Grace Cell" },
        last_check_in_date: "2026-07-01",
        days_since_last_check_in: 28,
      },
    ],
  },
};

export function reportSummaryFor(
  role: ReportSummary["scope"]["role"],
): ReportSummary {
  if (role === "call_centre_member") {
    return {
      ...reportSummary,
      scope: {
        role,
        level: "pipeline",
        cell_group_ids: [],
      },
      first_timers: {
        this_month_count: reportSummary.first_timers.this_month_count,
        previous_month_count:
          reportSummary.first_timers.previous_month_count,
        overdue_follow_ups:
          reportSummary.first_timers.overdue_follow_ups,
        funnel: reportSummary.first_timers.funnel,
      },
      cell_ministry: undefined,
    };
  }
  if (role === "membership_lead") {
    return {
      ...reportSummary,
      scope: {
        role,
        level: "first_timer_ministry",
        cell_group_ids: [],
      },
      cell_ministry: undefined,
    };
  }
  return {
    ...reportSummary,
    scope: {
      role,
      level:
        role === "area_leader"
          ? "area"
          : role === "cell_leader"
            ? "cell_leader"
            : "church",
      cell_group_ids: [7, 8],
    },
  };
}
