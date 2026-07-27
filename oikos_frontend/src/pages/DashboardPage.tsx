import { useState } from "react";
import { Link } from "react-router-dom";

import type { UserRole } from "../api/auth";
import { useAuth } from "../auth/AuthContext";
import { ROLE_LABELS } from "../auth/roleAccess";
import {
  ConversionSwitch,
  FunnelChart,
  MetricCard,
  NeedsAttentionList,
  percentage,
  reportDate,
  ReportingError,
  ReportingLoading,
} from "../components/reporting/ReportUI";
import { useReportSummary } from "../hooks/useReports";

interface QuickAction {
  description: string;
  label: string;
  to: string;
}

const actionsByRole: Record<UserRole, QuickAction[]> = {
  admin: [
    {
      label: "Open follow-up",
      description: "Move first-timers forward",
      to: "/follow-up",
    },
    {
      label: "Record attendance",
      description: "Submit a Cell meeting",
      to: "/attendance",
    },
    {
      label: "Invite a user",
      description: "Grow the ministry team",
      to: "/user-invitations",
    },
    {
      label: "View reports",
      description: "Explore church-wide detail",
      to: "/reports",
    },
  ],
  coordinator: [
    {
      label: "Manage Cell Groups",
      description: "Review teams and rosters",
      to: "/cell-groups",
    },
    {
      label: "Record attendance",
      description: "Submit a Cell meeting",
      to: "/attendance",
    },
    {
      label: "Invite a leader",
      description: "Add Area or Cell Leaders",
      to: "/user-invitations",
    },
    {
      label: "View reports",
      description: "Explore church-wide detail",
      to: "/reports",
    },
  ],
  membership_lead: [
    {
      label: "Open follow-up",
      description: "Work the first-timer pipeline",
      to: "/follow-up",
    },
    {
      label: "Find a Cell Group",
      description: "Choose the right assignment",
      to: "/cell-groups",
    },
    {
      label: "Invite call centre",
      description: "Add follow-up support",
      to: "/user-invitations",
    },
    {
      label: "View reports",
      description: "Study conversion and retention",
      to: "/reports",
    },
  ],
  call_centre_member: [
    {
      label: "Open follow-up",
      description: "Continue the next conversation",
      to: "/follow-up",
    },
    {
      label: "Find a Cell Group",
      description: "Prepare an assignment",
      to: "/cell-groups",
    },
  ],
  area_leader: [
    {
      label: "Open my cells",
      description: "Review supervised Cell Groups",
      to: "/cell-groups",
    },
    {
      label: "Record attendance",
      description: "Submit for a supervised cell",
      to: "/attendance",
    },
    {
      label: "View reports",
      description: "Compare supervised cells",
      to: "/reports",
    },
  ],
  cell_leader: [
    {
      label: "Open my cells",
      description: "Review every Cell you lead",
      to: "/cell-groups",
    },
    {
      label: "Record attendance",
      description: "Submit a Cell meeting",
      to: "/attendance",
    },
    {
      label: "View reports",
      description: "See your Cell ministry detail",
      to: "/reports",
    },
  ],
};

const scopeCopy: Record<UserRole, string> = {
  admin: "A church-wide view of connection, care, and Cell ministry.",
  coordinator: "A church-wide view of connection, care, and Cell ministry.",
  membership_lead: "Your first-timer conversion and retention picture.",
  call_centre_member: "The pipeline volume that needs your attention today.",
  area_leader: "Connection and care across every Cell Group you supervise.",
  cell_leader: "Connection and care across every Cell Group you lead.",
};

function firstName(
  firstNameValue: string,
  username: string,
) {
  return firstNameValue.trim() || username;
}

export function DashboardPage() {
  const { user } = useAuth();
  const summaryQuery = useReportSummary();
  const [conversionPeriod, setConversionPeriod] = useState<
    "monthly" | "all_time"
  >("monthly");

  if (!user) return null;

  const actions = actionsByRole[user.role];
  const summary = summaryQuery.data;
  const firstTimers = summary?.first_timers;
  const cellMinistry = summary?.cell_ministry;

  return (
    <div className="space-y-8">
      <header className="overflow-hidden rounded-[2rem] bg-emerald-950 text-white shadow-xl shadow-emerald-950/10">
        <div className="grid gap-8 px-6 py-8 md:grid-cols-[1.3fr_0.7fr] md:px-10 md:py-10">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-300">
              {ROLE_LABELS[user.role]} dashboard
            </p>
            <h1 className="mt-3 font-serif text-4xl font-bold leading-tight md:text-5xl">
              Welcome back, {firstName(user.first_name, user.username)}.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-emerald-100">
              {scopeCopy[user.role]}
            </p>
          </div>
          <div className="self-end rounded-3xl border border-white/10 bg-white/10 p-5">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-300">
              Reporting date
            </p>
            <p className="mt-2 text-xl font-bold">
              {summary ? reportDate(summary.periods.as_of) : "Loading…"}
            </p>
            <p className="mt-1 text-sm text-emerald-200">
              Monday–Sunday · Africa/Lagos
            </p>
          </div>
        </div>
      </header>

      <section aria-labelledby="quick-actions-title">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">
              Keep ministry moving
            </p>
            <h2
              id="quick-actions-title"
              className="mt-1 font-serif text-2xl font-bold"
            >
              Quick actions
            </h2>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {actions.map((action) => (
            <Link
              key={action.to}
              to={action.to}
              className="group rounded-3xl border border-stone-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
            >
              <span className="flex items-center justify-between gap-3 font-bold text-stone-950">
                {action.label}
                <span
                  aria-hidden="true"
                  className="text-emerald-700 transition group-hover:translate-x-1"
                >
                  →
                </span>
              </span>
              <span className="mt-2 block text-sm text-stone-500">
                {action.description}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {summaryQuery.isPending && (
        <ReportingLoading label="Loading dashboard metrics…" />
      )}

      {summaryQuery.isError && (
        <ReportingError onRetry={() => void summaryQuery.refetch()} />
      )}

      {summary && firstTimers && (
        <>
          <section aria-labelledby="overview-title">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">
                At a glance
              </p>
              <h2
                id="overview-title"
                className="mt-1 font-serif text-3xl font-bold"
              >
                Ministry overview
              </h2>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="First-timers this month"
                value={firstTimers.this_month_count}
                detail={`${firstTimers.previous_month_count} received last month`}
              />
              <MetricCard
                accent={firstTimers.overdue_follow_ups > 0 ? "amber" : "emerald"}
                label="Overdue follow-ups"
                value={firstTimers.overdue_follow_ups}
                detail="New or Contacted for 7+ full days"
              />
              {firstTimers.retention && (
                <MetricCard
                  accent="sky"
                  label="First-timer retention"
                  value={percentage(firstTimers.retention)}
                  detail={`${firstTimers.retention.numerator} of ${firstTimers.retention.denominator} current assignments retained`}
                />
              )}
              {cellMinistry && (
                <MetricCard
                  accent={
                    cellMinistry.current_status.critical > 0
                      ? "red"
                      : "emerald"
                  }
                  label="Members needing care"
                  value={
                    cellMinistry.current_status.at_risk +
                    cellMinistry.current_status.critical
                  }
                  detail={`${cellMinistry.current_status.at_risk} At-Risk · ${cellMinistry.current_status.critical} Critical`}
                />
              )}
            </div>
          </section>

          <section className="grid gap-6 xl:grid-cols-[0.72fr_1.28fr]">
            {firstTimers.conversion && (
              <ConversionSwitch
                current={firstTimers.conversion.monthly.current}
                allTime={firstTimers.conversion.all_time}
                change={
                  firstTimers.conversion.monthly.change_percentage_points
                }
                period={conversionPeriod}
                onPeriodChange={setConversionPeriod}
              />
            )}
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm md:p-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-stone-500">
                    All-time pipeline
                  </p>
                  <h2 className="mt-1 font-serif text-2xl font-bold">
                    Follow-up funnel
                  </h2>
                </div>
                {user.role !== "call_centre_member" && (
                  <Link
                    to="/reports"
                    className="text-sm font-bold text-emerald-800 hover:underline"
                  >
                    Full report
                  </Link>
                )}
              </div>
              <div className="mt-5">
                <FunnelChart stages={firstTimers.funnel} compact />
              </div>
            </div>
          </section>

          {cellMinistry && (
            <section className="grid gap-6 lg:grid-cols-2">
              <article className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-stone-500">
                      Cell health
                    </p>
                    <h2 className="mt-1 font-serif text-2xl font-bold">
                      Attendance and care
                    </h2>
                  </div>
                  <Link
                    to="/reports"
                    className="text-sm font-bold text-emerald-800 hover:underline"
                  >
                    Compare cells
                  </Link>
                </div>
                <dl className="mt-6 grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-2xl bg-stone-50 p-4">
                    <dt className="text-xs font-semibold text-stone-500">
                      This week
                    </dt>
                    <dd className="mt-2 text-2xl font-bold">
                      {percentage(cellMinistry.attendance.weekly)}
                    </dd>
                  </div>
                  <div className="rounded-2xl bg-stone-50 p-4">
                    <dt className="text-xs font-semibold text-stone-500">
                      Four weeks
                    </dt>
                    <dd className="mt-2 text-2xl font-bold">
                      {percentage(
                        cellMinistry.attendance.trailing_four_weeks,
                      )}
                    </dd>
                  </div>
                  <div className="rounded-2xl bg-stone-50 p-4">
                    <dt className="text-xs font-semibold text-stone-500">
                      Care done
                    </dt>
                    <dd className="mt-2 text-2xl font-bold">
                      {percentage(
                        cellMinistry.welfare_check_in_completion,
                      )}
                    </dd>
                  </div>
                </dl>
              </article>

              <article className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-stone-500">
                      Welfare follow-through
                    </p>
                    <h2 className="mt-1 font-serif text-2xl font-bold">
                      Needs attention
                    </h2>
                  </div>
                  <Link
                    to="/reports"
                    className="text-sm font-bold text-emerald-800 hover:underline"
                  >
                    See all
                  </Link>
                </div>
                <div className="mt-3">
                  <NeedsAttentionList
                    members={cellMinistry.needs_attention}
                    limit={4}
                  />
                </div>
              </article>
            </section>
          )}
        </>
      )}
    </div>
  );
}
