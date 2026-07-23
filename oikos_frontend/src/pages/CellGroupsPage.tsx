import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { apiErrorMessage, apiFieldErrors } from "../api/errors";
import type {
  CellGroup,
  CreateCellGroupInput,
  LeadershipOption,
  MeetingDay,
} from "../api/cellGroups";
import type { CurrentUser } from "../api/auth";
import { useAuth } from "../auth/AuthContext";
import {
  useAssignCellGroupAreaLeader,
  useAssignCellGroupLeader,
  useCellGroups,
  useCreateCellGroup,
  useLeadershipOptions,
} from "../hooks/useCellGroups";

const meetingDays: MeetingDay[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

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

function sentenceCase(value: string) {
  return `${value.charAt(0).toUpperCase()}${value.slice(1)}`;
}

function formatMeetingTime(value: string) {
  const [hoursValue, minutesValue] = value.split(":");
  const hours = Number(hoursValue);
  const minutes = Number(minutesValue);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return value;
  const suffix = hours >= 12 ? "PM" : "AM";
  const displayHours = hours % 12 || 12;
  return `${displayHours}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

function CellGroupCard({
  cellGroup,
  onManageLeadership,
  user,
}: {
  cellGroup: CellGroup;
  onManageLeadership?: () => void;
  user: CurrentUser;
}) {
  const isCellLeader = cellGroup.leader.id === user.id;
  const isAreaLeader = cellGroup.area_leader?.id === user.id;
  const memberCount =
    typeof cellGroup.current_member_count === "number"
      ? cellGroup.current_member_count
      : null;

  return (
    <article
      className={`flex h-full flex-col rounded-[2rem] border bg-white p-6 shadow-sm ${
        isCellLeader || isAreaLeader
          ? "border-emerald-300 ring-4 ring-emerald-50"
          : "border-stone-200"
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">
            Cell Group
          </p>
          <h2 className="mt-2 font-serif text-2xl font-bold text-stone-950">
            {cellGroup.name}
          </h2>
        </div>
        {memberCount !== null && (
          <div
            className="shrink-0 rounded-2xl bg-emerald-50 px-3 py-2 text-center"
            aria-label={`${memberCount} current members`}
          >
            <span className="block font-serif text-xl font-bold text-emerald-900">
              {memberCount}
            </span>
            <span className="block text-[0.65rem] font-bold uppercase tracking-wide text-emerald-700">
              Members
            </span>
          </div>
        )}
      </div>

      {(isCellLeader || isAreaLeader) && (
        <div className="mt-4 flex flex-wrap gap-2" aria-label="Your responsibilities">
          {isCellLeader && (
            <span className="rounded-full bg-emerald-800 px-3 py-1 text-xs font-bold text-white">
              You lead this cell
            </span>
          )}
          {isAreaLeader && (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
              Area oversight
            </span>
          )}
        </div>
      )}

      <dl className="mt-6 grid gap-4 text-sm">
        <div>
          <dt className="font-bold uppercase tracking-[0.12em] text-stone-400">
            Meets
          </dt>
          <dd className="mt-1 font-semibold text-stone-800">
            {sentenceCase(cellGroup.meeting_day)} at{" "}
            {formatMeetingTime(cellGroup.meeting_time)}
          </dd>
        </div>
        <div>
          <dt className="font-bold uppercase tracking-[0.12em] text-stone-400">
            Location
          </dt>
          <dd className="mt-1 leading-6 text-stone-700">{cellGroup.location}</dd>
        </div>
        <div className="grid gap-3 border-t border-stone-100 pt-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-bold uppercase tracking-[0.12em] text-stone-400">
              Cell Leader
            </dt>
            <dd className="mt-1 font-semibold text-stone-800">
              {personName(cellGroup.leader)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-bold uppercase tracking-[0.12em] text-stone-400">
              Area Leader
            </dt>
            <dd className="mt-1 font-semibold text-stone-800">
              {cellGroup.area_leader
                ? personName(cellGroup.area_leader)
                : "Not assigned"}
            </dd>
          </div>
        </div>
      </dl>

      {cellGroup.capacity !== null && (
        <p className="mt-auto border-t border-stone-100 pt-4 text-xs font-semibold text-stone-500">
          {memberCount === null
            ? `Capacity: ${cellGroup.capacity}`
            : `${memberCount} of ${cellGroup.capacity} capacity`}
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        {!["membership_lead", "call_centre_member"].includes(user.role) && (
          <Link
            to={`/cell-groups/${cellGroup.id}`}
            className="inline-flex w-fit rounded-full bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-800 transition hover:bg-emerald-100"
          >
            View roster
          </Link>
        )}
        {onManageLeadership && (
          <button
            type="button"
            onClick={onManageLeadership}
            aria-label={`${
              user.role === "area_leader"
                ? "Reassign Cell Leader"
                : "Manage leadership"
            } for ${cellGroup.name}`}
            className="rounded-full border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-900 transition hover:bg-amber-100"
          >
            {user.role === "area_leader"
              ? "Reassign Cell Leader"
              : "Manage leadership"}
          </button>
        )}
      </div>
    </article>
  );
}

type LeadershipChange = "leader" | "area_leader";

function LeadershipManagementDialog({
  cellGroup,
  onChanged,
  onClose,
  options,
  optionsError,
  optionsPending,
  retryOptions,
  user,
}: {
  cellGroup: CellGroup;
  onChanged: (message: string) => void;
  onClose: () => void;
  options: LeadershipOption[];
  optionsError: boolean;
  optionsPending: boolean;
  retryOptions: () => void;
  user: CurrentUser;
}) {
  const [leaderId, setLeaderId] = useState(String(cellGroup.leader.id));
  const [areaLeaderId, setAreaLeaderId] = useState(
    cellGroup.area_leader ? String(cellGroup.area_leader.id) : "",
  );
  const [pendingChange, setPendingChange] =
    useState<LeadershipChange | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const leaderMutation = useAssignCellGroupLeader();
  const areaLeaderMutation = useAssignCellGroupAreaLeader();
  const canAssignAreaLeader =
    user.role === "admin" || user.role === "coordinator";
  const leaderOptions = options.filter(
    (option) =>
      option.role === "cell_leader" ||
      option.id === cellGroup.area_leader?.id,
  );
  const areaLeaderOptions = options.filter(
    (option) => option.role === "area_leader",
  );
  const selectedLeader = leaderOptions.find(
    (option) => option.id === Number(leaderId),
  );
  const selectedAreaLeader = areaLeaderOptions.find(
    (option) => option.id === Number(areaLeaderId),
  );
  const areaLeaderAlsoLeads =
    cellGroup.area_leader?.id === cellGroup.leader.id;
  const incompatibleAreaChange =
    areaLeaderAlsoLeads &&
    Boolean(areaLeaderId) &&
    Number(areaLeaderId) !== cellGroup.area_leader?.id;
  const mutationPending =
    leaderMutation.isPending || areaLeaderMutation.isPending;

  function showMutationError(
    mutationError: unknown,
    fields: string[],
    fallback: string,
  ) {
    const errors = apiFieldErrors(mutationError);
    setFieldErrors(errors);
    if (!fields.some((field) => Boolean(errors[field]))) {
      setError(apiErrorMessage(mutationError, fallback));
    }
  }

  function confirmChange() {
    setError(null);
    setFieldErrors({});

    if (pendingChange === "leader") {
      leaderMutation.mutate(
        { cellGroupId: cellGroup.id, leaderId: Number(leaderId) },
        {
          onSuccess: (updated) => {
            setLeaderId(String(updated.leader.id));
            setPendingChange(null);
            onChanged(
              `${updated.name}'s Cell Leader is now ${personName(updated.leader)}.`,
            );
          },
          onError: (mutationError) =>
            showMutationError(
              mutationError,
              ["leader", "leader_id"],
              "The Cell Leader could not be reassigned. Please try again.",
            ),
        },
      );
      return;
    }

    if (pendingChange === "area_leader") {
      areaLeaderMutation.mutate(
        {
          cellGroupId: cellGroup.id,
          areaLeaderId: Number(areaLeaderId),
        },
        {
          onSuccess: (updated) => {
            setAreaLeaderId(
              updated.area_leader ? String(updated.area_leader.id) : "",
            );
            setPendingChange(null);
            onChanged(
              `${updated.name}'s Area Leader is now ${
                updated.area_leader
                  ? personName(updated.area_leader)
                  : "not assigned"
              }.`,
            );
          },
          onError: (mutationError) =>
            showMutationError(
              mutationError,
              ["area_leader", "area_leader_id", "leader"],
              "The Area Leader could not be reassigned. Please try again.",
            ),
        },
      );
    }
  }

  const confirmationName =
    pendingChange === "leader"
      ? selectedLeader && personName(selectedLeader)
      : selectedAreaLeader && personName(selectedAreaLeader);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-stone-950/55 p-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="manage-leadership-title"
        className="my-6 w-full max-w-2xl rounded-[2rem] bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-5 border-b border-stone-200 p-6 md:p-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700">
              Leadership
            </p>
            <h2
              id="manage-leadership-title"
              className="mt-2 font-serif text-3xl font-bold"
            >
              Manage {cellGroup.name}
            </h2>
            <p className="mt-2 text-stone-600">
              Reassign accountability without changing either user account.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close leadership management"
            onClick={onClose}
            disabled={mutationPending}
            className="grid size-10 shrink-0 place-items-center rounded-full border border-stone-300 text-xl text-stone-600 disabled:opacity-60"
          >
            ×
          </button>
        </div>

        {optionsError ? (
          <div className="p-8 text-center">
            <p role="alert" className="text-red-800">
              Leadership choices could not be loaded.
            </p>
            <button
              type="button"
              onClick={retryOptions}
              className="mt-5 rounded-full bg-red-800 px-6 py-3 font-semibold text-white"
            >
              Try again
            </button>
          </div>
        ) : (
          <div className="space-y-6 p-6 md:p-8">
            {error && (
              <p
                role="alert"
                className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                {error}
              </p>
            )}

            <section className="rounded-3xl border border-stone-200 p-5">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-stone-500">
                Current Cell Leader
              </p>
              <p className="mt-1 font-serif text-xl font-bold">
                {personName(cellGroup.leader)}
              </p>
              <label
                htmlFor="replacement-cell-leader"
                className="mt-5 block text-sm font-semibold"
              >
                New Cell Leader
              </label>
              <select
                id="replacement-cell-leader"
                value={leaderId}
                disabled={optionsPending || mutationPending}
                onChange={(event) => {
                  setLeaderId(event.target.value);
                  setPendingChange(null);
                  setFieldErrors({});
                  setError(null);
                }}
                className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 disabled:bg-stone-100"
              >
                <option value="">
                  {optionsPending ? "Loading leaders…" : "Select a Cell Leader"}
                </option>
                {leaderOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {personName(option)}
                    {option.role === "area_leader"
                      ? " (supervising Area Leader)"
                      : ""}
                  </option>
                ))}
              </select>
              <FieldError
                id="replacement-cell-leader-error"
                message={
                  fieldErrors.leader_id ??
                  (pendingChange === "leader" ? fieldErrors.leader : undefined)
                }
              />
              <button
                type="button"
                disabled={
                  mutationPending ||
                  !leaderId ||
                  Number(leaderId) === cellGroup.leader.id
                }
                onClick={() => setPendingChange("leader")}
                className="mt-4 rounded-full bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
              >
                Review Cell Leader change
              </button>
            </section>

            {canAssignAreaLeader && (
              <section className="rounded-3xl border border-stone-200 p-5">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-stone-500">
                  Current Area Leader
                </p>
                <p className="mt-1 font-serif text-xl font-bold">
                  {cellGroup.area_leader
                    ? personName(cellGroup.area_leader)
                    : "Not assigned"}
                </p>
                <label
                  htmlFor="replacement-area-leader"
                  className="mt-5 block text-sm font-semibold"
                >
                  New Area Leader
                </label>
                <select
                  id="replacement-area-leader"
                  value={areaLeaderId}
                  disabled={optionsPending || mutationPending}
                  onChange={(event) => {
                    setAreaLeaderId(event.target.value);
                    setPendingChange(null);
                    setFieldErrors({});
                    setError(null);
                  }}
                  className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 disabled:bg-stone-100"
                >
                  <option value="">
                    {optionsPending
                      ? "Loading Area Leaders…"
                      : "Select an Area Leader"}
                  </option>
                  {areaLeaderOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {personName(option)}
                    </option>
                  ))}
                </select>
                {incompatibleAreaChange && (
                  <p
                    role="alert"
                    className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950"
                  >
                    {personName(cellGroup.area_leader!)} also leads this cell.
                    Assign a Cell Leader first, then change the Area Leader.
                  </p>
                )}
                <FieldError
                  id="replacement-area-leader-error"
                  message={
                    fieldErrors.area_leader_id ??
                    fieldErrors.area_leader ??
                    (pendingChange === "area_leader"
                      ? fieldErrors.leader
                      : undefined)
                  }
                />
                <button
                  type="button"
                  disabled={
                    mutationPending ||
                    !areaLeaderId ||
                    Number(areaLeaderId) === cellGroup.area_leader?.id ||
                    incompatibleAreaChange
                  }
                  onClick={() => setPendingChange("area_leader")}
                  className="mt-4 rounded-full bg-amber-600 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                >
                  Review Area Leader change
                </button>
              </section>
            )}

            {pendingChange && confirmationName && (
              <section className="rounded-3xl border border-amber-300 bg-amber-50 p-5">
                <h3 className="font-serif text-xl font-bold text-amber-950">
                  Confirm leadership change
                </h3>
                <p className="mt-2 text-sm leading-6 text-amber-950">
                  Assign {confirmationName} as{" "}
                  {pendingChange === "leader"
                    ? "Cell Leader"
                    : "Area Leader"}{" "}
                  for {cellGroup.name}? The current assignment will be replaced
                  immediately.
                </p>
                <div className="mt-4 flex flex-wrap justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setPendingChange(null)}
                    disabled={mutationPending}
                    className="rounded-full border border-amber-400 px-5 py-2.5 text-sm font-bold text-amber-950"
                  >
                    Keep current leadership
                  </button>
                  <button
                    type="button"
                    onClick={confirmChange}
                    disabled={mutationPending}
                    className="rounded-full bg-amber-700 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                  >
                    {mutationPending ? "Reassigning…" : "Confirm reassignment"}
                  </button>
                </div>
              </section>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

interface FormState {
  name: string;
  leaderId: string;
  areaLeaderId: string;
  meetingDay: MeetingDay;
  meetingTime: string;
  location: string;
  capacity: string;
}

function initialForm(user: CurrentUser): FormState {
  return {
    name: "",
    leaderId: "",
    areaLeaderId: user.role === "area_leader" ? String(user.id) : "",
    meetingDay: "saturday",
    meetingTime: "",
    location: "",
    capacity: "",
  };
}

function FieldError({
  id,
  message,
}: {
  id: string;
  message: string | undefined;
}) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-2 text-sm text-red-700">
      {message}
    </p>
  );
}

function CreateCellGroupDialog({
  onClose,
  onCreated,
  options,
  optionsError,
  optionsPending,
  retryOptions,
  user,
}: {
  onClose: () => void;
  onCreated: (cellGroup: CellGroup) => void;
  options: LeadershipOption[];
  optionsError: boolean;
  optionsPending: boolean;
  retryOptions: () => void;
  user: CurrentUser;
}) {
  const [form, setForm] = useState<FormState>(() => initialForm(user));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const createMutation = useCreateCellGroup();
  const areaOptions = options.filter((option) => option.role === "area_leader");
  const leaderOptions = useMemo(() => {
    const eligibleAreaId =
      user.role === "area_leader" ? user.id : Number(form.areaLeaderId);
    return options.filter(
      (option) =>
        option.role === "cell_leader" || option.id === eligibleAreaId,
    );
  }, [form.areaLeaderId, options, user.id, user.role]);

  function updateAreaLeader(areaLeaderId: string) {
    const currentLeader = options.find(
      (option) => option.id === Number(form.leaderId),
    );
    setForm((current) => ({
      ...current,
      areaLeaderId,
      leaderId:
        currentLeader?.role === "area_leader" &&
        currentLeader.id !== Number(areaLeaderId)
          ? ""
          : current.leaderId,
    }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const input: CreateCellGroupInput = {
      name: form.name.trim(),
      leader_id: Number(form.leaderId),
      meeting_day: form.meetingDay,
      meeting_time: form.meetingTime,
      location: form.location.trim(),
      capacity: form.capacity ? Number(form.capacity) : null,
    };
    if (user.role !== "area_leader") {
      input.area_leader_id = form.areaLeaderId
        ? Number(form.areaLeaderId)
        : null;
    }

    createMutation.mutate(input, {
      onSuccess: onCreated,
      onError: (mutationError) => {
        const errors = apiFieldErrors(mutationError);
        setFieldErrors(errors);
        const hasDisplayedFieldError = [
          "name",
          "leader",
          "leader_id",
          "area_leader",
          "area_leader_id",
          "meeting_day",
          "meeting_time",
          "location",
          "capacity",
        ].some((field) => Boolean(errors[field]));
        if (!hasDisplayedFieldError) {
          setError(
            apiErrorMessage(
              mutationError,
              "The Cell Group could not be created. Please try again.",
            ),
          );
        }
      },
    });
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-stone-950/55 p-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-cell-group-title"
        className="my-6 w-full max-w-3xl rounded-[2rem] bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-5 border-b border-stone-200 p-6 md:p-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">
              Community structure
            </p>
            <h2
              id="create-cell-group-title"
              className="mt-2 font-serif text-3xl font-bold"
            >
              Create a Cell Group
            </h2>
            <p className="mt-2 text-stone-600">
              Set the meeting details and accountable leadership.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close create Cell Group form"
            onClick={onClose}
            disabled={createMutation.isPending}
            className="grid size-10 shrink-0 place-items-center rounded-full border border-stone-300 text-xl text-stone-600 disabled:opacity-60"
          >
            ×
          </button>
        </div>

        {optionsError ? (
          <div className="p-8 text-center">
            <p role="alert" className="text-red-800">
              Leadership choices could not be loaded.
            </p>
            <button
              type="button"
              onClick={retryOptions}
              className="mt-5 rounded-full bg-red-800 px-6 py-3 font-semibold text-white"
            >
              Try again
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-5 p-6 md:grid-cols-2 md:p-8">
            {error && (
              <p
                role="alert"
                className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800 md:col-span-2"
              >
                {error}
              </p>
            )}

            <div className="md:col-span-2">
              <label htmlFor="cell-name" className="text-sm font-semibold">
                Cell Group name
              </label>
              <input
                id="cell-name"
                required
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
                aria-describedby={fieldErrors.name ? "cell-name-error" : undefined}
                className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
                placeholder="Grace Cell"
              />
              <FieldError id="cell-name-error" message={fieldErrors.name} />
            </div>

            {user.role === "area_leader" ? (
              <div>
                <span className="text-sm font-semibold">Area supervision</span>
                <p className="mt-2 rounded-2xl bg-emerald-50 px-4 py-3 font-semibold text-emerald-900">
                  {personName(user)} — your area
                </p>
              </div>
            ) : (
              <div>
                <label htmlFor="cell-area-leader" className="text-sm font-semibold">
                  Area Leader
                </label>
                <select
                  id="cell-area-leader"
                  value={form.areaLeaderId}
                  onChange={(event) => updateAreaLeader(event.target.value)}
                  className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
                >
                  <option value="">Not assigned</option>
                  {areaOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {personName(option)}
                    </option>
                  ))}
                </select>
                <FieldError
                  id="cell-area-leader-error"
                  message={fieldErrors.area_leader_id ?? fieldErrors.area_leader}
                />
              </div>
            )}

            <div>
              <label htmlFor="cell-leader" className="text-sm font-semibold">
                Cell Leader
              </label>
              <select
                id="cell-leader"
                required
                disabled={optionsPending}
                value={form.leaderId}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    leaderId: event.target.value,
                  }))
                }
                aria-describedby={
                  fieldErrors.leader_id || fieldErrors.leader
                    ? "cell-leader-error"
                    : undefined
                }
                className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100 disabled:bg-stone-100"
              >
                <option value="">
                  {optionsPending ? "Loading leaders…" : "Select a Cell Leader"}
                </option>
                {leaderOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {personName(option)}
                    {option.role === "area_leader"
                      ? " (supervising Area Leader)"
                      : ""}
                  </option>
                ))}
              </select>
              <FieldError
                id="cell-leader-error"
                message={fieldErrors.leader_id ?? fieldErrors.leader}
              />
            </div>

            <div>
              <label htmlFor="cell-meeting-day" className="text-sm font-semibold">
                Meeting day
              </label>
              <select
                id="cell-meeting-day"
                value={form.meetingDay}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    meetingDay: event.target.value as MeetingDay,
                  }))
                }
                className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
              >
                {meetingDays.map((day) => (
                  <option key={day} value={day}>
                    {sentenceCase(day)}
                  </option>
                ))}
              </select>
              <FieldError
                id="cell-meeting-day-error"
                message={fieldErrors.meeting_day}
              />
            </div>

            <div>
              <label htmlFor="cell-meeting-time" className="text-sm font-semibold">
                Meeting time
              </label>
              <input
                id="cell-meeting-time"
                type="time"
                required
                value={form.meetingTime}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    meetingTime: event.target.value,
                  }))
                }
                className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
              />
              <FieldError
                id="cell-meeting-time-error"
                message={fieldErrors.meeting_time}
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="cell-location" className="text-sm font-semibold">
                Meeting location
              </label>
              <textarea
                id="cell-location"
                required
                rows={2}
                value={form.location}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    location: event.target.value,
                  }))
                }
                className="mt-2 w-full resize-none rounded-2xl border border-stone-300 px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
                placeholder="House number, street, and area"
              />
              <FieldError
                id="cell-location-error"
                message={fieldErrors.location}
              />
            </div>

            <div>
              <label htmlFor="cell-capacity" className="text-sm font-semibold">
                Capacity <span className="font-normal text-stone-500">(optional)</span>
              </label>
              <input
                id="cell-capacity"
                type="number"
                min={1}
                value={form.capacity}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    capacity: event.target.value,
                  }))
                }
                className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
                placeholder="20"
              />
              <FieldError
                id="cell-capacity-error"
                message={fieldErrors.capacity}
              />
            </div>

            <div className="flex items-end justify-end gap-3 md:col-span-2">
              <button
                type="button"
                onClick={onClose}
                disabled={createMutation.isPending}
                className="rounded-full border border-stone-300 px-6 py-3 font-semibold text-stone-700 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={createMutation.isPending || optionsPending}
                className="rounded-full bg-emerald-700 px-6 py-3 font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
              >
                {createMutation.isPending ? "Creating…" : "Create Cell Group"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}

export function CellGroupsPage() {
  const { user } = useAuth();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [managedCellGroupId, setManagedCellGroupId] = useState<number | null>(
    null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const directoryQuery = useCellGroups();
  const canCreate =
    user?.role === "admin" ||
    user?.role === "coordinator" ||
    user?.role === "area_leader";
  const optionsQuery = useLeadershipOptions(Boolean(canCreate));

  if (!user) return null;

  const cellGroups = directoryQuery.data ?? [];
  const managedCellGroup = cellGroups.find(
    (cellGroup) => cellGroup.id === managedCellGroupId,
  );
  const isAssignmentDirectory =
    user.role === "membership_lead" || user.role === "call_centre_member";

  return (
    <div>
      <section className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-700">
            Community
          </p>
          <h1 className="mt-2 font-serif text-4xl font-bold text-stone-950">
            Cell groups
          </h1>
          <p className="mt-3 max-w-2xl leading-7 text-stone-600">
            {isAssignmentDirectory
              ? "Find the right community for a first-timer using current meeting and leadership details."
              : "See the communities in your scope, their meeting rhythm, and accountable leaders."}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="rounded-2xl border border-stone-200 bg-white px-5 py-3 text-right shadow-sm">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-stone-500">
              In your scope
            </p>
            <p className="mt-1 font-serif text-3xl font-bold text-emerald-800">
              {directoryQuery.isPending ? "—" : cellGroups.length}
            </p>
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setIsCreateOpen(true);
              }}
              className="rounded-full bg-emerald-700 px-6 py-3 font-semibold text-white shadow-sm transition hover:bg-emerald-800"
            >
              Create Cell Group
            </button>
          )}
        </div>
      </section>

      {isAssignmentDirectory && (
        <section className="mt-7 rounded-3xl border border-sky-200 bg-sky-50 px-5 py-4 text-sm leading-6 text-sky-950">
          This is an assignment directory. Member totals, rosters, and Cell Group
          administration are not available for your role.
        </section>
      )}

      {notice && (
        <p
          role="status"
          className="mt-7 rounded-2xl bg-emerald-50 px-5 py-4 text-sm font-semibold text-emerald-900"
        >
          {notice}
        </p>
      )}

      {directoryQuery.isPending && (
        <div
          role="status"
          aria-label="Loading Cell Groups"
          className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3"
        >
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-80 animate-pulse rounded-[2rem] border border-stone-200 bg-white"
            />
          ))}
        </div>
      )}

      {directoryQuery.isError && (
        <section className="mt-8 rounded-3xl border border-red-200 bg-red-50 px-6 py-10 text-center">
          <h2 className="font-serif text-2xl font-bold text-red-950">
            Cell Groups could not be loaded
          </h2>
          <p role="alert" className="mt-3 text-red-800">
            Check your connection and try again.
          </p>
          <button
            type="button"
            onClick={() => void directoryQuery.refetch()}
            className="mt-6 rounded-full bg-red-800 px-6 py-3 font-semibold text-white"
          >
            Try again
          </button>
        </section>
      )}

      {directoryQuery.isSuccess && cellGroups.length === 0 && (
        <section className="mt-8 rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-emerald-100 text-xl font-bold text-emerald-800">
            0
          </span>
          <h2 className="mt-5 font-serif text-2xl font-bold">
            No Cell Groups in your scope
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-stone-600">
            {canCreate
              ? "Create the first Cell Group to begin building its community."
              : "Cell Groups will appear here when they become available to your role."}
          </p>
        </section>
      )}

      {directoryQuery.isSuccess && cellGroups.length > 0 && (
        <section
          aria-label="Cell Group directory"
          className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3"
        >
          {cellGroups.map((cellGroup) => (
            <CellGroupCard
              key={cellGroup.id}
              cellGroup={cellGroup}
              user={user}
              onManageLeadership={
                user.role === "admin" ||
                user.role === "coordinator" ||
                (user.role === "area_leader" &&
                  cellGroup.area_leader?.id === user.id)
                  ? () => {
                      setNotice(null);
                      setManagedCellGroupId(cellGroup.id);
                    }
                  : undefined
              }
            />
          ))}
        </section>
      )}

      {isCreateOpen && canCreate && (
        <CreateCellGroupDialog
          user={user}
          options={optionsQuery.data ?? []}
          optionsPending={optionsQuery.isPending}
          optionsError={optionsQuery.isError}
          retryOptions={() => void optionsQuery.refetch()}
          onClose={() => setIsCreateOpen(false)}
          onCreated={(created) => {
            setIsCreateOpen(false);
            setNotice(`${created.name} was created successfully.`);
          }}
        />
      )}

      {managedCellGroup && canCreate && (
        <LeadershipManagementDialog
          cellGroup={managedCellGroup}
          user={user}
          options={optionsQuery.data ?? []}
          optionsPending={optionsQuery.isPending}
          optionsError={optionsQuery.isError}
          retryOptions={() => void optionsQuery.refetch()}
          onClose={() => setManagedCellGroupId(null)}
          onChanged={setNotice}
        />
      )}
    </div>
  );
}
