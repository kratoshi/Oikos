import type {
  ActivityAttendance,
  ActivityStatusTransition,
  CareCheckIn,
} from "../../api/memberCare";
import type { CellMemberStatus } from "../../api/cellGroups";

interface MemberActivityTimelineProps {
  attendance: ActivityAttendance[];
  statusTransitions: ActivityStatusTransition[];
  checkIns: CareCheckIn[];
  onEditCheckIn?: (checkIn: CareCheckIn) => void;
  onDeleteCheckIn?: (checkIn: CareCheckIn) => void;
}

type TimelineItem =
  | { kind: "attendance"; timestamp: string; value: ActivityAttendance }
  | {
      kind: "transition";
      timestamp: string;
      value: ActivityStatusTransition;
    }
  | { kind: "check_in"; timestamp: string; value: CareCheckIn };

const dateFormatter = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
});
const dateTimeFormatter = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
  timeStyle: "short",
});

const statusLabels: Record<CellMemberStatus, string> = {
  active: "Active",
  at_risk: "At-Risk",
  critical: "Critical",
  inactive: "Inactive",
};

function personName(person: {
  username: string;
  first_name: string;
  last_name: string;
}) {
  return (
    [person.first_name, person.last_name].filter(Boolean).join(" ") ||
    person.username
  );
}

function timelineItems({
  attendance,
  statusTransitions,
  checkIns,
}: Omit<
  MemberActivityTimelineProps,
  "onEditCheckIn" | "onDeleteCheckIn"
>) {
  return [
    ...attendance.map(
      (value): TimelineItem => ({
        kind: "attendance",
        timestamp: value.meeting_at,
        value,
      }),
    ),
    ...statusTransitions.map(
      (value): TimelineItem => ({
        kind: "transition",
        timestamp: value.changed_at,
        value,
      }),
    ),
    ...checkIns.map(
      (value): TimelineItem => ({
        kind: "check_in",
        timestamp: `${value.check_in_date}T12:00:00`,
        value,
      }),
    ),
  ].sort(
    (left, right) =>
      new Date(right.timestamp).getTime() -
        new Date(left.timestamp).getTime() ||
      right.value.id - left.value.id,
  );
}

export function MemberActivityTimeline({
  attendance,
  statusTransitions,
  checkIns,
  onEditCheckIn,
  onDeleteCheckIn,
}: MemberActivityTimelineProps) {
  const items = timelineItems({ attendance, statusTransitions, checkIns });

  if (items.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-stone-300 px-5 py-8 text-center text-stone-500">
        No attendance or welfare activity has been recorded yet.
      </p>
    );
  }

  return (
    <ol aria-label="Member activity timeline" className="space-y-4">
      {items.map((item) => {
        if (item.kind === "attendance") {
          return (
            <li
              key={`attendance-${item.value.id}`}
              className="rounded-2xl border border-stone-200 bg-white p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-stone-500">
                    Attendance
                  </p>
                  <p className="mt-1 font-bold text-stone-900">
                    {item.value.present ? "Present" : "Absent"}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    item.value.present
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-red-100 text-red-800"
                  }`}
                >
                  {item.value.present ? "Present" : "Absent"}
                </span>
              </div>
              <p className="mt-3 text-sm text-stone-600">
                {item.value.cell_group.name} ·{" "}
                {dateFormatter.format(
                  new Date(`${item.value.meeting_date}T00:00:00`),
                )}
              </p>
            </li>
          );
        }

        if (item.kind === "transition") {
          return (
            <li
              key={`transition-${item.value.id}`}
              className="rounded-2xl border border-amber-200 bg-amber-50 p-4"
            >
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-amber-700">
                Status change
              </p>
              <p className="mt-1 font-bold text-stone-900">
                {statusLabels[item.value.old_status]} →{" "}
                {statusLabels[item.value.new_status]}
              </p>
              <p className="mt-3 text-sm text-stone-600">
                {item.value.cell_group
                  ? `${item.value.cell_group.name} · `
                  : ""}
                {dateTimeFormatter.format(new Date(item.value.changed_at))}
                {item.value.changed_by
                  ? ` · ${personName(item.value.changed_by)}`
                  : " · Attendance engine"}
              </p>
            </li>
          );
        }

        const checkIn = item.value;
        return (
          <li
            key={`check-in-${checkIn.id}`}
            className="rounded-2xl border border-sky-200 bg-sky-50 p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-sky-700">
                  Welfare check-in
                </p>
                <p className="mt-1 text-sm text-stone-600">
                  {checkIn.cell_group.name} ·{" "}
                  {dateFormatter.format(
                    new Date(`${checkIn.check_in_date}T00:00:00`),
                  )}
                </p>
              </div>
              {(checkIn.can_edit || checkIn.can_delete) && (
                <div className="flex gap-2">
                  {checkIn.can_edit && onEditCheckIn && (
                    <button
                      type="button"
                      onClick={() => onEditCheckIn(checkIn)}
                      className="rounded-full border border-sky-300 bg-white px-3 py-1.5 text-xs font-bold text-sky-900"
                    >
                      Edit
                    </button>
                  )}
                  {checkIn.can_delete && onDeleteCheckIn && (
                    <button
                      type="button"
                      onClick={() => onDeleteCheckIn(checkIn)}
                      className="rounded-full px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50"
                    >
                      Delete
                    </button>
                  )}
                </div>
              )}
            </div>
            <p className="mt-3 whitespace-pre-wrap leading-6 text-stone-800">
              {checkIn.notes}
            </p>
            <p className="mt-3 text-xs text-stone-500">
              Logged by {personName(checkIn.checked_in_by)} · Status was{" "}
              {statusLabels[checkIn.member_status_at_time]}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
