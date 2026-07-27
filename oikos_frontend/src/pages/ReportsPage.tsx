import { useState } from "react";

import {
  CellComparisonTable,
  ConversionSwitch,
  FunnelChart,
  MetricCard,
  NeedsAttentionList,
  percentage,
  reportDate,
  ReportingError,
  ReportingLoading,
  StatusEventList,
} from "../components/reporting/ReportUI";
import { useReportSummary } from "../hooks/useReports";

export function ReportsPage() {
  const summaryQuery = useReportSummary();
  const [conversionPeriod, setConversionPeriod] = useState<
    "monthly" | "all_time"
  >("monthly");

  if (summaryQuery.isPending) {
    return <ReportingLoading label="Loading detailed reports…" />;
  }
  if (summaryQuery.isError || !summaryQuery.data) {
    return (
      <ReportingError
        title="Detailed reports are unavailable"
        onRetry={() => void summaryQuery.refetch()}
      />
    );
  }

  const summary = summaryQuery.data;
  const firstTimers = summary.first_timers;
  const cellMinistry = summary.cell_ministry;

  return (
    <div className="space-y-8">
      <header className="rounded-[2rem] bg-emerald-950 p-7 text-white md:p-10">
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-300">
          Ministry insight
        </p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-5">
          <div>
            <h1 className="font-serif text-4xl font-bold md:text-5xl">
              Reports
            </h1>
            <p className="mt-3 max-w-2xl leading-7 text-emerald-100">
              Follow the path from first visit to belonging, and see where
              leaders need support to care well.
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/10 px-5 py-4">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-300">
              As at
            </p>
            <p className="mt-1 font-bold">
              {reportDate(summary.periods.as_of)}
            </p>
          </div>
        </div>
      </header>

      <section aria-labelledby="first-timer-report-title">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">
          Integration ministry
        </p>
        <h2
          id="first-timer-report-title"
          className="mt-1 font-serif text-3xl font-bold"
        >
          First-timer outcomes
        </h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Received this month"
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
              label="Retention"
              value={percentage(firstTimers.retention)}
              detail={`${firstTimers.retention.numerator} retained from ${firstTimers.retention.denominator} current assignments`}
            />
          )}
          {firstTimers.conversion && (
            <MetricCard
              accent="violet"
              label="Previous-month conversion"
              value={percentage(
                firstTimers.conversion.monthly.previous,
              )}
              detail="Comparison baseline"
            />
          )}
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[0.65fr_1.35fr]">
        {firstTimers.conversion && (
          <ConversionSwitch
            current={firstTimers.conversion.monthly.current}
            allTime={firstTimers.conversion.all_time}
            change={firstTimers.conversion.monthly.change_percentage_points}
            period={conversionPeriod}
            onPeriodChange={setConversionPeriod}
          />
        )}
        <article className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-stone-500">
            All-time distribution
          </p>
          <h2 className="mt-1 font-serif text-2xl font-bold">
            Follow-up funnel
          </h2>
          <div className="mt-5">
            <FunnelChart stages={firstTimers.funnel} compact />
          </div>
        </article>
      </section>

      {cellMinistry && (
        <>
          <section aria-labelledby="cell-ministry-report-title">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">
              Cell ministry
            </p>
            <h2
              id="cell-ministry-report-title"
              className="mt-1 font-serif text-3xl font-bold"
            >
              Attendance and member care
            </h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Attendance this week"
                value={percentage(cellMinistry.attendance.weekly)}
                detail={`${cellMinistry.attendance.weekly.numerator} present from ${cellMinistry.attendance.weekly.denominator} attendance records`}
              />
              <MetricCard
                accent="sky"
                label="Trailing four weeks"
                value={percentage(
                  cellMinistry.attendance.trailing_four_weeks,
                )}
                detail="Weighted across all submitted meetings"
              />
              <MetricCard
                accent={
                  cellMinistry.current_status.critical > 0
                    ? "red"
                    : "emerald"
                }
                label="At-Risk / Critical"
                value={`${cellMinistry.current_status.at_risk} / ${cellMinistry.current_status.critical}`}
                detail="Current member status"
              />
              <MetricCard
                accent="violet"
                label="Welfare completion"
                value={percentage(
                  cellMinistry.welfare_check_in_completion,
                )}
                detail="Recent care for members who need it"
              />
            </div>
          </section>

          <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm md:p-7">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-stone-500">
              Scope comparison
            </p>
            <h2 className="mt-1 font-serif text-2xl font-bold">
              Cell-by-cell performance
            </h2>
            <p className="mt-2 text-sm text-stone-500">
              Attendance is weighted from all roster records submitted in each
              period.
            </p>
            <div className="mt-5">
              <CellComparisonTable cells={cellMinistry.cells} />
            </div>
          </section>

          <section className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
            <article className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-stone-500">
                Welfare follow-through
              </p>
              <h2 className="mt-1 font-serif text-2xl font-bold">
                Needs attention
              </h2>
              <p className="mt-2 text-sm text-stone-500">
                Critical members appear first, followed by the longest gap in
                care.
              </p>
              <div className="mt-3">
                <NeedsAttentionList
                  members={cellMinistry.needs_attention}
                />
              </div>
            </article>

            <article className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-stone-500">
                Monday–Sunday
              </p>
              <h2 className="mt-1 font-serif text-2xl font-bold">
                Status changes this week
              </h2>
              <div className="mt-5 grid gap-5 md:grid-cols-3">
                <section>
                  <h3 className="font-bold text-amber-900">Newly At-Risk</h3>
                  <StatusEventList
                    events={cellMinistry.status_changes.newly_at_risk}
                    emptyLabel="No new At-Risk transitions."
                    tone="amber"
                  />
                </section>
                <section>
                  <h3 className="font-bold text-red-800">Newly Critical</h3>
                  <StatusEventList
                    events={cellMinistry.status_changes.newly_critical}
                    emptyLabel="No new Critical transitions."
                    tone="red"
                  />
                </section>
                <section>
                  <h3 className="font-bold text-emerald-800">
                    Recovered to Active
                  </h3>
                  <StatusEventList
                    events={
                      cellMinistry.status_changes.recovered_to_active
                    }
                    emptyLabel="No recoveries recorded this week."
                    tone="emerald"
                  />
                </section>
              </div>
            </article>
          </section>
        </>
      )}
    </div>
  );
}
