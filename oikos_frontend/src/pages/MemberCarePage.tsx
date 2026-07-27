import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";

import { apiErrorMessage, apiFieldErrors } from "../api/errors";
import type { CellMemberStatus } from "../api/cellGroups";
import type { CareCheckIn } from "../api/memberCare";
import { MemberActivityTimeline } from "../components/care/MemberActivityTimeline";
import {
  useCreateCareCheckIn,
  useDeleteCareCheckIn,
  useMemberActivity,
  useUpdateCareCheckIn,
} from "../hooks/useMemberCare";

const statusLabels: Record<CellMemberStatus, string> = {
  active: "Active",
  at_risk: "At-Risk",
  critical: "Critical",
  inactive: "Inactive",
};

const statusStyles: Record<CellMemberStatus, string> = {
  active: "bg-stone-100 text-stone-700",
  at_risk: "bg-amber-100 text-amber-900",
  critical: "bg-red-100 text-red-800",
  inactive: "bg-stone-200 text-stone-700",
};

const dateTimeFormatter = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
  timeStyle: "short",
});

function localDateValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function CheckInDialog({
  checkIn,
  isPending,
  serverError,
  onClose,
  onSubmit,
}: {
  checkIn: CareCheckIn | null;
  isPending: boolean;
  serverError: string | null;
  onClose: () => void;
  onSubmit: (input: {
    check_in_date: string;
    notes: string;
  }) => void;
}) {
  const today = localDateValue();
  const [checkInDate, setCheckInDate] = useState(
    checkIn?.check_in_date ?? today,
  );
  const [notes, setNotes] = useState(checkIn?.notes ?? "");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedNotes = notes.trim();
    const errors: Record<string, string> = {};
    if (!checkInDate) errors.check_in_date = "Choose a check-in date.";
    if (checkInDate > today) {
      errors.check_in_date = "Check-in dates cannot be in the future.";
    }
    if (!trimmedNotes) errors.notes = "Write a short welfare note.";
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;
    onSubmit({ check_in_date: checkInDate, notes: trimmedNotes });
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/55 p-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="check-in-dialog-title"
        className="w-full max-w-lg rounded-[2rem] bg-white p-6 shadow-2xl sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-700">
              Member care
            </p>
            <h2
              id="check-in-dialog-title"
              className="mt-2 font-serif text-3xl font-bold"
            >
              {checkIn ? "Edit check-in" : "Log a check-in"}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close check-in form"
            onClick={onClose}
            disabled={isPending}
            className="grid size-10 place-items-center rounded-full border border-stone-300 text-xl"
          >
            ×
          </button>
        </div>
        <form noValidate onSubmit={submit} className="mt-6 space-y-5">
          {serverError && (
            <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-red-800">
              {serverError}
            </p>
          )}
          <div>
            <label htmlFor="check-in-date" className="text-sm font-semibold">
              Check-in date
            </label>
            <input
              id="check-in-date"
              type="date"
              required
              max={today}
              value={checkInDate}
              onChange={(event) => {
                setCheckInDate(event.target.value);
                setFieldErrors({});
              }}
              className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3"
            />
            {fieldErrors.check_in_date && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                {fieldErrors.check_in_date}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="check-in-notes" className="text-sm font-semibold">
              Welfare notes
            </label>
            <textarea
              id="check-in-notes"
              required
              rows={5}
              value={notes}
              onChange={(event) => {
                setNotes(event.target.value);
                setFieldErrors({});
              }}
              placeholder="Record how the member is doing and any next step…"
              className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3"
            />
            {fieldErrors.notes && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                {fieldErrors.notes}
              </p>
            )}
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="rounded-full border border-stone-300 px-5 py-3 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-full bg-sky-700 px-5 py-3 font-bold text-white disabled:opacity-60"
            >
              {isPending
                ? "Saving…"
                : checkIn
                  ? "Save changes"
                  : "Log check-in"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export function MemberCarePage() {
  const params = useParams();
  const memberId = Number(params.memberId);
  const validId = Number.isInteger(memberId) && memberId > 0;
  const activityQuery = useMemberActivity(validId ? memberId : 0);
  const createMutation = useCreateCareCheckIn(memberId);
  const updateMutation = useUpdateCareCheckIn(memberId);
  const deleteMutation = useDeleteCareCheckIn(memberId);
  const [dialogCheckIn, setDialogCheckIn] = useState<
    CareCheckIn | null | undefined
  >(undefined);
  const [deletingCheckIn, setDeletingCheckIn] =
    useState<CareCheckIn | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!validId) {
    return (
      <section className="rounded-3xl border border-red-200 bg-red-50 p-8">
        <h1 className="font-serif text-3xl font-bold text-red-950">
          Invalid member
        </h1>
        <Link to="/cell-groups" className="mt-5 inline-block font-bold text-red-800">
          Return to Cell Groups
        </Link>
      </section>
    );
  }

  function mutationError(mutationErrorValue: unknown, fallback: string) {
    const fields = apiFieldErrors(mutationErrorValue);
    setError(
      fields.check_in_date ??
        fields.notes ??
        apiErrorMessage(mutationErrorValue, fallback),
    );
  }

  function saveCheckIn(input: {
    check_in_date: string;
    notes: string;
  }) {
    setNotice(null);
    setError(null);
    if (dialogCheckIn) {
      updateMutation.mutate(
        { checkInId: dialogCheckIn.id, ...input },
        {
          onSuccess: () => {
            setDialogCheckIn(undefined);
            setNotice("The welfare check-in was updated.");
          },
          onError: (mutationErrorValue) =>
            mutationError(
              mutationErrorValue,
              "The welfare check-in could not be updated.",
            ),
        },
      );
      return;
    }
    createMutation.mutate(input, {
      onSuccess: () => {
        setDialogCheckIn(undefined);
        setNotice("The welfare check-in was logged.");
      },
      onError: (mutationErrorValue) =>
        mutationError(
          mutationErrorValue,
          "The welfare check-in could not be logged.",
        ),
    });
  }

  function confirmDelete() {
    if (!deletingCheckIn) return;
    setNotice(null);
    setError(null);
    deleteMutation.mutate(deletingCheckIn.id, {
      onSuccess: () => {
        setDeletingCheckIn(null);
        setNotice("The welfare check-in was deleted.");
      },
      onError: (mutationErrorValue) =>
        mutationError(
          mutationErrorValue,
          "The welfare check-in could not be deleted.",
        ),
    });
  }

  const activity = activityQuery.data;
  const membership = activity?.current_membership;
  const mutationPending =
    createMutation.isPending || updateMutation.isPending;

  return (
    <div>
      <Link
        to={
          membership
            ? `/cell-groups/${membership.cell_group.id}`
            : "/cell-groups"
        }
        className="text-sm font-bold text-emerald-800 hover:underline"
      >
        ← Back to Cell Group
      </Link>

      {activityQuery.isPending && (
        <div role="status" className="mt-6 space-y-4">
          <div className="h-40 animate-pulse rounded-3xl bg-stone-200" />
          <div className="h-72 animate-pulse rounded-3xl bg-stone-200" />
          <span className="sr-only">Loading member care profile…</span>
        </div>
      )}

      {activityQuery.isError && (
        <section className="mt-6 rounded-3xl border border-red-200 bg-red-50 p-8 text-center">
          <h1 className="font-serif text-3xl font-bold text-red-950">
            Member care unavailable
          </h1>
          <p role="alert" className="mt-3 text-red-800">
            {apiErrorMessage(
              activityQuery.error,
              "This member’s care history could not be loaded.",
            )}
          </p>
          <button
            type="button"
            onClick={() => void activityQuery.refetch()}
            className="mt-5 rounded-full bg-red-800 px-5 py-3 font-bold text-white"
          >
            Try again
          </button>
        </section>
      )}

      {activity && (
        <>
          <header className="mt-6 rounded-[2rem] bg-emerald-950 p-6 text-white md:p-8">
            <div className="flex flex-wrap items-start justify-between gap-5">
              <div>
                <p className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-300">
                  Member care profile
                </p>
                <h1 className="mt-2 font-serif text-4xl font-bold">
                  {activity.member.name}
                </h1>
                <p className="mt-3 text-emerald-100">
                  {activity.member.phone || "No phone recorded"} ·{" "}
                  {membership?.cell_group.name ?? "No current Cell Group"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <span
                  className={`rounded-full px-4 py-2 text-sm font-bold ${statusStyles[activity.current_status]}`}
                >
                  {statusLabels[activity.current_status]}
                </span>
                {activity.member.source === "first_timer" && (
                  <span className="rounded-full bg-sky-100 px-4 py-2 text-sm font-bold text-sky-900">
                    {activity.is_retained ? "Retained" : "Retention in progress"}
                  </span>
                )}
              </div>
            </div>
            {activity.retained_at && (
              <p className="mt-4 text-sm text-emerald-100">
                Retained on{" "}
                {dateTimeFormatter.format(new Date(activity.retained_at))}
              </p>
            )}
          </header>

          {(notice || error) && (
            <div className="mt-5 space-y-3">
              {notice && (
                <p role="status" className="rounded-2xl bg-emerald-50 px-5 py-4 text-emerald-900">
                  {notice}
                </p>
              )}
              {error && (
                <p role="alert" className="rounded-2xl bg-red-50 px-5 py-4 text-red-800">
                  {error}
                </p>
              )}
            </div>
          )}

          <section className="mt-6 rounded-3xl border border-stone-200 bg-stone-50 p-5 md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-700">
                  Transfer-aware history
                </p>
                <h2 className="mt-2 font-serif text-3xl font-bold">
                  Attendance and welfare timeline
                </h2>
                <p className="mt-2 max-w-2xl text-stone-600">
                  Earlier Cell Group activity remains visible so current leaders
                  have the context needed to care well.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDialogCheckIn(null);
                  setNotice(null);
                  setError(null);
                }}
                className="rounded-full bg-sky-700 px-5 py-3 font-bold text-white"
              >
                Log check-in
              </button>
            </div>
            <div className="mt-6">
              <MemberActivityTimeline
                attendance={activity.attendance}
                statusTransitions={activity.status_transitions}
                checkIns={activity.check_ins}
                onEditCheckIn={(checkIn) => {
                  setDialogCheckIn(checkIn);
                  setNotice(null);
                  setError(null);
                }}
                onDeleteCheckIn={setDeletingCheckIn}
              />
            </div>
          </section>
        </>
      )}

      {dialogCheckIn !== undefined && (
        <CheckInDialog
          key={dialogCheckIn?.id ?? "new"}
          checkIn={dialogCheckIn}
          isPending={mutationPending}
          serverError={error}
          onClose={() => setDialogCheckIn(undefined)}
          onSubmit={saveCheckIn}
        />
      )}

      {deletingCheckIn && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/55 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-check-in-title"
            className="w-full max-w-md rounded-[2rem] bg-white p-7 shadow-2xl"
          >
            <h2 id="delete-check-in-title" className="font-serif text-3xl font-bold">
              Delete this check-in?
            </h2>
            <p className="mt-4 text-stone-600">
              The entry will be removed from the visible timeline but retained
              in the audit trail.
            </p>
            {error && (
              <p role="alert" className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-red-800">
                {error}
              </p>
            )}
            <div className="mt-7 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeletingCheckIn(null)}
                disabled={deleteMutation.isPending}
                className="rounded-full border border-stone-300 px-5 py-3 font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleteMutation.isPending}
                className="rounded-full bg-red-700 px-5 py-3 font-bold text-white disabled:opacity-60"
              >
                {deleteMutation.isPending ? "Deleting…" : "Delete check-in"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
