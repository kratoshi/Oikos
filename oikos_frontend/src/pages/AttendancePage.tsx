import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { apiErrorMessage } from "../api/errors";
import type { CellMemberStatus } from "../api/cellGroups";
import {
  useCellGroupAttendance,
  useCellGroups,
  useSubmitCellGroupAttendance,
} from "../hooks/useCellGroups";

const statusLabels: Record<CellMemberStatus, string> = {
  active: "Active",
  at_risk: "At-Risk",
  critical: "Critical",
  inactive: "Inactive",
};

const statusStyles: Record<CellMemberStatus, string> = {
  active: "bg-emerald-100 text-emerald-900",
  at_risk: "bg-amber-100 text-amber-900",
  critical: "bg-red-100 text-red-800",
  inactive: "bg-stone-200 text-stone-700",
};

const meetingDateFormatter = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "full",
});

const deadlineFormatter = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
  timeStyle: "short",
});

function localDateValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function validMeetingDate(value: string | null, today: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value > today) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00`);
  return !Number.isNaN(parsed.getTime()) && localDateValue(parsed) === value;
}

function meetingDateLabel(value: string) {
  return meetingDateFormatter.format(new Date(`${value}T00:00:00`));
}

function attendanceState(
  submitted: boolean,
  selected: boolean,
) {
  if (selected) return "Present";
  if (submitted) return "Absent";
  return "Not recorded";
}

export function AttendancePage() {
  const today = localDateValue();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedDate = searchParams.get("date");
  const meetingDate = validMeetingDate(requestedDate, today)
    ? requestedDate!
    : today;
  const requestedCellId = Number(searchParams.get("cell_group"));
  const selectedCellId =
    Number.isInteger(requestedCellId) && requestedCellId > 0
      ? requestedCellId
      : 0;
  const directoryQuery = useCellGroups();
  const attendanceQuery = useCellGroupAttendance(
    selectedCellId,
    meetingDate,
  );
  const submission = useSubmitCellGroupAttendance(selectedCellId);
  const [presentMemberIds, setPresentMemberIds] = useState<number[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const groups = useMemo(
    () =>
      [...(directoryQuery.data ?? [])].sort((left, right) =>
        left.name.localeCompare(right.name),
      ),
    [directoryQuery.data],
  );
  const selectedGroup = groups.find((group) => group.id === selectedCellId);
  const snapshot = attendanceQuery.data;
  const selectedIdSet = useMemo(
    () => new Set(presentMemberIds),
    [presentMemberIds],
  );

  useEffect(() => {
    if (requestedDate === meetingDate) return;
    const next = new URLSearchParams(searchParams);
    next.set("date", meetingDate);
    setSearchParams(next, { replace: true });
  }, [meetingDate, requestedDate, searchParams, setSearchParams]);

  useEffect(() => {
    if (!directoryQuery.isSuccess || groups.length === 0) return;
    if (groups.some((group) => group.id === selectedCellId)) return;
    const next = new URLSearchParams(searchParams);
    next.set("cell_group", String(groups[0].id));
    next.set("date", meetingDate);
    setSearchParams(next, { replace: true });
  }, [
    directoryQuery.isSuccess,
    groups,
    meetingDate,
    searchParams,
    selectedCellId,
    setSearchParams,
  ]);

  useEffect(() => {
    if (!snapshot) {
      setPresentMemberIds([]);
      return;
    }
    setPresentMemberIds(
      snapshot.records
        .filter((record) => record.present === true)
        .map((record) => record.member_id),
    );
  }, [snapshot]);

  function updateSearchParameter(name: "cell_group" | "date", value: string) {
    const next = new URLSearchParams(searchParams);
    next.set(name, value);
    if (name === "cell_group") next.set("date", meetingDate);
    setSearchParams(next);
    setNotice(null);
    setError(null);
  }

  function togglePresent(memberId: number) {
    setPresentMemberIds((current) =>
      current.includes(memberId)
        ? current.filter((id) => id !== memberId)
        : [...current, memberId],
    );
    setNotice(null);
    setError(null);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCellId || !snapshot) return;
    setNotice(null);
    setError(null);
    submission.mutate(
      {
        meeting_date: meetingDate,
        present_member_ids: presentMemberIds,
      },
      {
        onSuccess: (saved) => {
          setNotice(
            saved.id === snapshot.id && snapshot.submitted
              ? "Attendance was updated successfully."
              : "Attendance was submitted successfully.",
          );
        },
        onError: (mutationError) =>
          setError(
            apiErrorMessage(
              mutationError,
              "Attendance could not be saved. Please try again.",
            ),
          ),
      },
    );
  }

  const records = snapshot?.records ?? [];
  const presentCount = records.filter((record) =>
    selectedIdSet.has(record.member_id),
  ).length;
  const absentOrUnmarkedCount = records.length - presentCount;
  const loadingAttendance =
    selectedCellId > 0 && attendanceQuery.isPending;

  return (
    <div>
      <header className="rounded-[2rem] bg-emerald-950 p-6 text-white md:p-8">
        <p className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-300">
          Cell meetings
        </p>
        <h1 className="mt-2 font-serif text-4xl font-bold">Attendance</h1>
        <p className="mt-3 max-w-3xl text-emerald-100">
          Record the complete roster for a regular, special, or makeup meeting.
          Anyone not marked present will be recorded absent when you submit.
        </p>
      </header>

      <section className="mt-6 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm md:p-6">
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <label htmlFor="attendance-cell" className="text-sm font-semibold">
              Cell Group
            </label>
            <select
              id="attendance-cell"
              value={selectedCellId || ""}
              onChange={(event) =>
                updateSearchParameter("cell_group", event.target.value)
              }
              disabled={directoryQuery.isPending || groups.length === 0}
              className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100 disabled:bg-stone-100"
            >
              <option value="">Select a Cell Group</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="attendance-date" className="text-sm font-semibold">
              Meeting date
            </label>
            <input
              id="attendance-date"
              type="date"
              max={today}
              value={meetingDate}
              onChange={(event) => {
                if (validMeetingDate(event.target.value, today)) {
                  updateSearchParameter("date", event.target.value);
                }
              }}
              className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
            />
          </div>
        </div>
      </section>

      {directoryQuery.isPending && (
        <div role="status" className="mt-6 space-y-4">
          <div className="h-28 animate-pulse rounded-3xl bg-stone-200" />
          <span className="sr-only">Loading accessible Cell Groups…</span>
        </div>
      )}

      {directoryQuery.isError && (
        <section className="mt-6 rounded-3xl border border-red-200 bg-red-50 p-8 text-center">
          <h2 className="font-serif text-2xl font-bold text-red-950">
            Cell Groups unavailable
          </h2>
          <p role="alert" className="mt-3 text-red-800">
            {apiErrorMessage(
              directoryQuery.error,
              "Your accessible Cell Groups could not be loaded.",
            )}
          </p>
          <button
            type="button"
            onClick={() => void directoryQuery.refetch()}
            className="mt-5 rounded-full bg-red-800 px-5 py-3 font-bold text-white"
          >
            Try again
          </button>
        </section>
      )}

      {directoryQuery.isSuccess && groups.length === 0 && (
        <section className="mt-6 rounded-3xl border border-dashed border-stone-300 bg-white p-10 text-center">
          <h2 className="font-serif text-2xl font-bold">
            No Cell Groups available
          </h2>
          <p className="mt-3 text-stone-600">
            There are no Cell Groups in your attendance scope.
          </p>
        </section>
      )}

      {loadingAttendance && (
        <div role="status" className="mt-6 space-y-4">
          <div className="h-24 animate-pulse rounded-3xl bg-stone-200" />
          <div className="h-72 animate-pulse rounded-3xl bg-stone-200" />
          <span className="sr-only">Loading attendance roster…</span>
        </div>
      )}

      {selectedCellId > 0 && attendanceQuery.isError && (
        <section className="mt-6 rounded-3xl border border-red-200 bg-red-50 p-8 text-center">
          <h2 className="font-serif text-2xl font-bold text-red-950">
            Attendance unavailable
          </h2>
          <p role="alert" className="mt-3 text-red-800">
            {apiErrorMessage(
              attendanceQuery.error,
              "Attendance could not be loaded for this meeting.",
            )}
          </p>
          <button
            type="button"
            onClick={() => void attendanceQuery.refetch()}
            className="mt-5 rounded-full bg-red-800 px-5 py-3 font-bold text-white"
          >
            Try again
          </button>
        </section>
      )}

      {snapshot && selectedGroup && (
        <form onSubmit={submit} className="mt-6">
          <section
            className={`rounded-3xl border p-5 md:p-6 ${
              snapshot.submitted
                ? "border-emerald-200 bg-emerald-50"
                : "border-amber-200 bg-amber-50"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-stone-600">
                  {snapshot.submitted
                    ? "Submitted attendance"
                    : "No submission yet"}
                </p>
                <h2 className="mt-2 font-serif text-2xl font-bold">
                  {selectedGroup.name} · {meetingDateLabel(meetingDate)}
                </h2>
                <p className="mt-2 text-sm text-stone-700">
                  {snapshot.submitted
                    ? `${presentCount} present · ${absentOrUnmarkedCount} absent`
                    : `${presentCount} marked present · ${absentOrUnmarkedCount} not recorded`}
                </p>
              </div>
              {snapshot.submitted && snapshot.editable_until && (
                <p className="rounded-2xl bg-white/70 px-4 py-3 text-sm text-stone-700">
                  {snapshot.is_editable
                    ? `Editable until ${deadlineFormatter.format(
                        new Date(snapshot.editable_until),
                      )}`
                    : `Editing closed ${deadlineFormatter.format(
                        new Date(snapshot.editable_until),
                      )}`}
                </p>
              )}
            </div>
            {!snapshot.submitted && (
              <p className="mt-4 rounded-2xl bg-white/70 px-4 py-3 text-sm text-amber-950">
                These rows are not absences yet. On submission, all{" "}
                {absentOrUnmarkedCount} unmarked{" "}
                {absentOrUnmarkedCount === 1 ? "member" : "members"} will be
                recorded absent.
              </p>
            )}
            {snapshot.submitted && !snapshot.is_editable && (
              <p role="alert" className="mt-4 rounded-2xl bg-stone-100 px-4 py-3 text-sm text-stone-800">
                The seven-day correction window has closed. This attendance is
                now read-only.
              </p>
            )}
          </section>

          {notice && (
            <p role="status" className="mt-4 rounded-2xl bg-emerald-50 px-5 py-4 text-emerald-900">
              {notice}
            </p>
          )}
          {error && (
            <p role="alert" className="mt-4 rounded-2xl bg-red-50 px-5 py-4 text-red-800">
              {error}
            </p>
          )}

          {records.length === 0 ? (
            <section className="mt-4 rounded-3xl border border-dashed border-stone-300 bg-white p-10 text-center">
              <h3 className="font-serif text-2xl font-bold">No members to record</h3>
              <p className="mt-3 text-stone-600">
                This Cell Group had no roster members on the selected date.
              </p>
            </section>
          ) : (
            <section className="mt-4 overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
              <div className="divide-y divide-stone-200">
                {records.map((record) => {
                  const selected = selectedIdSet.has(record.member_id);
                  const state = attendanceState(
                    snapshot.submitted,
                    selected,
                  );
                  return (
                    <label
                      key={record.membership_id}
                      className={`flex cursor-pointer items-center gap-4 px-5 py-5 transition ${
                        snapshot.is_editable
                          ? "hover:bg-stone-50"
                          : "cursor-not-allowed opacity-75"
                      }`}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Mark ${record.member_name} present`}
                        checked={selected}
                        disabled={!snapshot.is_editable || submission.isPending}
                        onChange={() => togglePresent(record.member_id)}
                        className="size-6 shrink-0 accent-emerald-700"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold text-stone-900">
                          {record.member_name}
                        </span>
                        <span
                          className={`mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${statusStyles[record.member_status]}`}
                        >
                          {statusLabels[record.member_status]}
                        </span>
                      </span>
                      <span
                        className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                          state === "Present"
                            ? "bg-emerald-100 text-emerald-900"
                            : state === "Absent"
                              ? "bg-red-100 text-red-800"
                              : "bg-stone-100 text-stone-600"
                        }`}
                      >
                        {state}
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
            <Link
              to={`/cell-groups/${selectedCellId}`}
              className="font-bold text-emerald-800 hover:underline"
            >
              View Cell Group roster
            </Link>
            <button
              type="submit"
              disabled={!snapshot.is_editable || submission.isPending}
              className="rounded-full bg-emerald-700 px-6 py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submission.isPending
                ? "Saving…"
                : snapshot.submitted
                  ? "Update attendance"
                  : "Submit attendance"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
