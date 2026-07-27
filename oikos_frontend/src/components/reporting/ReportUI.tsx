import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import type {
  CellComparisonMetric,
  FunnelStageMetric,
  NeedsAttentionMember,
  ReportRate,
  StatusChangeEvent,
} from "../../api/reports";
import { FOLLOW_UP_STAGES } from "../followup/stages";

const dateFormatter = new Intl.DateTimeFormat("en-NG", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
  timeStyle: "short",
});

function parsedDate(value: string) {
  return new Date(value.includes("T") ? value : `${value}T00:00:00`);
}

export function reportDate(value: string) {
  return dateFormatter.format(parsedDate(value));
}

export function percentage(rate: ReportRate | undefined) {
  if (!rate || rate.percentage === null) return "—";
  return `${rate.percentage.toFixed(1)}%`;
}

export function MetricCard({
  accent = "emerald",
  detail,
  label,
  value,
}: {
  accent?: "emerald" | "amber" | "red" | "sky" | "violet";
  detail: ReactNode;
  label: string;
  value: ReactNode;
}) {
  const styles = {
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-950",
    amber: "border-amber-200 bg-amber-50 text-amber-950",
    red: "border-red-200 bg-red-50 text-red-950",
    sky: "border-sky-200 bg-sky-50 text-sky-950",
    violet: "border-violet-200 bg-violet-50 text-violet-950",
  };

  return (
    <article className={`rounded-3xl border p-5 ${styles[accent]}`}>
      <p className="text-xs font-bold uppercase tracking-[0.16em] opacity-65">
        {label}
      </p>
      <p className="mt-3 font-serif text-4xl font-bold">{value}</p>
      <div className="mt-2 text-sm opacity-75">{detail}</div>
    </article>
  );
}

export function ReportingLoading({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-6">
      <div className="h-36 animate-pulse rounded-[2rem] bg-stone-200" />
      <div className="grid gap-4 md:grid-cols-4">
        {[1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className="h-36 animate-pulse rounded-3xl bg-stone-200"
          />
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function ReportingError({
  onRetry,
  title = "Reporting data is unavailable",
}: {
  onRetry: () => void;
  title?: string;
}) {
  return (
    <section
      role="alert"
      className="rounded-3xl border border-red-200 bg-red-50 p-6 text-red-950"
    >
      <h2 className="font-serif text-2xl font-bold">{title}</h2>
      <p className="mt-2 text-sm text-red-800">
        Oikos could not load the latest figures. Your underlying records are
        unaffected.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 rounded-full bg-red-800 px-5 py-2.5 text-sm font-bold text-white"
      >
        Try again
      </button>
    </section>
  );
}

export function FunnelChart({
  stages,
  compact = false,
}: {
  stages: FunnelStageMetric[];
  compact?: boolean;
}) {
  const maximum = Math.max(1, ...stages.map((stage) => stage.count));

  return (
    <div
      aria-label="First-timer follow-up funnel"
      className={`grid gap-3 ${compact ? "sm:grid-cols-3 xl:grid-cols-6" : ""}`}
    >
      {stages.map((stage) => {
        const configured = FOLLOW_UP_STAGES.find(
          (item) => item.value === stage.stage,
        );
        const width = stage.count === 0 ? 0 : (stage.count / maximum) * 100;
        return (
          <article
            key={stage.stage}
            className={`rounded-2xl border border-t-4 border-stone-200 bg-white p-4 ${
              configured?.accent ?? "border-t-stone-400"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-semibold text-stone-700">
                {stage.label}
              </p>
              <strong className="text-xl">{stage.count}</strong>
            </div>
            <div
              aria-hidden="true"
              className="mt-4 h-1.5 overflow-hidden rounded-full bg-stone-100"
            >
              <div
                className="h-full rounded-full bg-emerald-600"
                style={{ width: `${width}%` }}
              />
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function ConversionSwitch({
  allTime,
  current,
  change,
  period,
  onPeriodChange,
}: {
  allTime: ReportRate;
  current: ReportRate;
  change: number | null;
  period: "monthly" | "all_time";
  onPeriodChange: (period: "monthly" | "all_time") => void;
}) {
  const shownRate = period === "monthly" ? current : allTime;
  const changeLabel =
    change === null
      ? "No previous-month comparison"
      : `${change > 0 ? "+" : ""}${change.toFixed(1)} percentage points from last month`;

  return (
    <article className="rounded-3xl bg-emerald-950 p-6 text-white">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-300">
            Conversion
          </p>
          <p className="mt-3 font-serif text-5xl font-bold">
            {percentage(shownRate)}
          </p>
        </div>
        <div
          role="group"
          aria-label="Conversion period"
          className="flex rounded-full bg-white/10 p-1"
        >
          {[
            ["monthly", "This month"],
            ["all_time", "All time"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={period === value}
              onClick={() =>
                onPeriodChange(value as "monthly" | "all_time")
              }
              className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                period === value
                  ? "bg-white text-emerald-950"
                  : "text-emerald-100 hover:bg-white/10"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-4 text-sm text-emerald-200">
        {shownRate.numerator} integrated from {shownRate.denominator}{" "}
        first-timers
      </p>
      {period === "monthly" && (
        <p className="mt-1 text-sm font-semibold text-emerald-100">
          {changeLabel}
        </p>
      )}
    </article>
  );
}

export function CellComparisonTable({
  cells,
}: {
  cells: CellComparisonMetric[];
}) {
  if (cells.length === 0) {
    return (
      <p className="rounded-2xl bg-stone-50 p-5 text-stone-600">
        No Cell Groups are available in this reporting scope.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[58rem] border-separate border-spacing-0 text-left text-sm">
        <thead>
          <tr className="text-xs uppercase tracking-[0.12em] text-stone-500">
            <th className="border-b border-stone-200 px-4 py-3">Cell Group</th>
            <th className="border-b border-stone-200 px-4 py-3">Members</th>
            <th className="border-b border-stone-200 px-4 py-3">This week</th>
            <th className="border-b border-stone-200 px-4 py-3">Four weeks</th>
            <th className="border-b border-stone-200 px-4 py-3">At-Risk</th>
            <th className="border-b border-stone-200 px-4 py-3">Critical</th>
            <th className="border-b border-stone-200 px-4 py-3">Care completed</th>
          </tr>
        </thead>
        <tbody>
          {cells.map((cell) => (
            <tr key={cell.id} className="text-stone-700">
              <th className="border-b border-stone-100 px-4 py-4 font-bold text-stone-950">
                <Link
                  to={`/cell-groups/${cell.id}`}
                  className="hover:text-emerald-800 hover:underline"
                >
                  {cell.name}
                </Link>
              </th>
              <td className="border-b border-stone-100 px-4 py-4">
                {cell.current_member_count}
              </td>
              <td className="border-b border-stone-100 px-4 py-4 font-semibold">
                {percentage(cell.weekly_attendance)}
              </td>
              <td className="border-b border-stone-100 px-4 py-4">
                {percentage(cell.trailing_four_week_attendance)}
              </td>
              <td className="border-b border-stone-100 px-4 py-4">
                {cell.at_risk_count}
              </td>
              <td className="border-b border-stone-100 px-4 py-4 text-red-800">
                {cell.critical_count}
              </td>
              <td className="border-b border-stone-100 px-4 py-4">
                {percentage(cell.welfare_check_in_completion)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function NeedsAttentionList({
  members,
  limit,
}: {
  members: NeedsAttentionMember[];
  limit?: number;
}) {
  const visible = typeof limit === "number" ? members.slice(0, limit) : members;
  if (visible.length === 0) {
    return (
      <div className="rounded-2xl bg-emerald-50 p-5 text-emerald-900">
        Every At-Risk or Critical member has a recent welfare check-in.
      </div>
    );
  }

  return (
    <ul className="divide-y divide-stone-100">
      {visible.map((member) => (
        <li key={member.member_id}>
          <Link
            to={`/members/${member.member_id}`}
            className="flex items-center justify-between gap-4 rounded-2xl px-3 py-4 transition hover:bg-stone-50"
          >
            <span>
              <span className="block font-bold text-stone-950">
                {member.member_name}
              </span>
              <span className="mt-1 block text-sm text-stone-500">
                {member.cell_group.name} ·{" "}
                {member.last_check_in_date
                  ? `Last checked ${reportDate(member.last_check_in_date)}`
                  : "No welfare check-in recorded"}
              </span>
            </span>
            <span
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                member.status === "critical"
                  ? "bg-red-100 text-red-800"
                  : "bg-amber-100 text-amber-900"
              }`}
            >
              {member.status === "critical" ? "Critical" : "At-Risk"}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function StatusEventList({
  emptyLabel,
  events,
  tone,
}: {
  emptyLabel: string;
  events: StatusChangeEvent[];
  tone: "amber" | "red" | "emerald";
}) {
  const styles = {
    amber: "bg-amber-100 text-amber-900",
    red: "bg-red-100 text-red-800",
    emerald: "bg-emerald-100 text-emerald-900",
  };

  if (events.length === 0) {
    return <p className="mt-4 text-sm text-stone-500">{emptyLabel}</p>;
  }

  return (
    <ul className="mt-4 space-y-3">
      {events.map((event) => (
        <li key={event.id} className="rounded-2xl border border-stone-200 p-4">
          <div className="flex items-start justify-between gap-3">
            <Link
              to={`/members/${event.member_id}`}
              className="font-bold hover:text-emerald-800 hover:underline"
            >
              {event.member_name}
            </Link>
            <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${styles[tone]}`}>
              {event.cell_group.name}
            </span>
          </div>
          <p className="mt-2 text-xs text-stone-500">
            {dateTimeFormatter.format(parsedDate(event.changed_at))}
          </p>
        </li>
      ))}
    </ul>
  );
}
