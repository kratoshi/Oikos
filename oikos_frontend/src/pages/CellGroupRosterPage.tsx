import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";

import { apiErrorMessage, apiFieldErrors } from "../api/errors";
import type { CellMember, CellMemberStatus } from "../api/cellGroups";
import { useAuth } from "../auth/AuthContext";
import {
  useCellGroup,
  useCellGroups,
  useCellMembers,
  useCreateCellMember,
  useTransferCellMembers,
  useUpdateCellMemberStatus,
} from "../hooks/useCellGroups";

const dateFormatter = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
});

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

const statusPriority: Record<CellMemberStatus, number> = {
  critical: 0,
  at_risk: 1,
  active: 2,
  inactive: 3,
};

const statusFilterOptions: Array<{
  value: "all" | CellMemberStatus;
  label: string;
}> = [
  { value: "all", label: "All statuses" },
  { value: "critical", label: "Critical" },
  { value: "at_risk", label: "At-Risk" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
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

function formatMeetingTime(value: string) {
  const [hoursValue, minutesValue] = value.split(":");
  const hours = Number(hoursValue);
  const minutes = Number(minutesValue);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return value;
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${
    hours >= 12 ? "PM" : "AM"
  }`;
}

function AddMemberDialog({
  cellGroupId,
  onClose,
  onCreated,
}: {
  cellGroupId: number;
  onClose: () => void;
  onCreated: (member: CellMember) => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const mutation = useCreateCellMember(cellGroupId);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setError(null);
    mutation.mutate(
      { name: name.trim(), phone: phone.trim() },
      {
        onSuccess: onCreated,
        onError: (mutationError) => {
          const errors = apiFieldErrors(mutationError);
          setFieldErrors(errors);
          if (!errors.name && !errors.phone) {
            setError(
              apiErrorMessage(
                mutationError,
                "The member could not be added. Please try again.",
              ),
            );
          }
        },
      },
    );
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/55 p-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-member-title"
        className="w-full max-w-lg rounded-[2rem] bg-white p-6 shadow-2xl sm:p-8"
      >
        <div className="flex items-start justify-between gap-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">
              Roster
            </p>
            <h2 id="add-member-title" className="mt-2 font-serif text-3xl font-bold">
              Add an existing member
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close add member form"
            onClick={onClose}
            disabled={mutation.isPending}
            className="grid size-10 place-items-center rounded-full border border-stone-300 text-xl"
          >
            ×
          </button>
        </div>
        <form onSubmit={submit} className="mt-7 space-y-5">
          {error && (
            <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-red-800">
              {error}
            </p>
          )}
          <div>
            <label htmlFor="member-name" className="text-sm font-semibold">
              Full name
            </label>
            <input
              id="member-name"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
            />
            {fieldErrors.name && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                {fieldErrors.name}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="member-phone" className="text-sm font-semibold">
              Phone <span className="font-normal text-stone-500">(optional)</span>
            </label>
            <input
              id="member-phone"
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
            />
            {fieldErrors.phone && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                {fieldErrors.phone}
              </p>
            )}
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={mutation.isPending}
              className="rounded-full border border-stone-300 px-5 py-3 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="rounded-full bg-emerald-700 px-5 py-3 font-semibold text-white disabled:opacity-60"
            >
              {mutation.isPending ? "Adding…" : "Add member"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export function CellGroupRosterPage() {
  const { user } = useAuth();
  const params = useParams();
  const cellGroupId = Number(params.cellGroupId);
  const validId = Number.isInteger(cellGroupId) && cellGroupId > 0;
  const groupQuery = useCellGroup(validId ? cellGroupId : 0);
  const rosterQuery = useCellMembers(validId ? cellGroupId : 0);
  const directoryQuery = useCellGroups();
  const statusMutation = useUpdateCellMemberStatus();
  const transferMutation = useTransferCellMembers();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [targetCellId, setTargetCellId] = useState("");
  const [isConfirmingTransfer, setIsConfirmingTransfer] = useState(false);
  const [statusFilter, setStatusFilter] = useState<
    "all" | CellMemberStatus
  >("all");
  const [notice, setNotice] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  if (!validId) {
    return (
      <section className="rounded-3xl border border-red-200 bg-red-50 p-8">
        <h1 className="font-serif text-3xl font-bold text-red-950">
          Invalid Cell Group
        </h1>
        <Link to="/cell-groups" className="mt-5 inline-block font-bold text-red-800">
          Return to Cell Groups
        </Link>
      </section>
    );
  }

  const canTransfer = ["admin", "coordinator", "area_leader"].includes(user.role);
  const members = rosterQuery.data ?? [];
  const targetCells = (directoryQuery.data ?? []).filter(
    (group) => group.id !== cellGroupId,
  );
  const statusCounts = members.reduce<Record<CellMemberStatus, number>>(
    (counts, member) => {
      counts[member.status] += 1;
      return counts;
    },
    { active: 0, at_risk: 0, critical: 0, inactive: 0 },
  );
  const visibleMembers = members
    .filter(
      (member) => statusFilter === "all" || member.status === statusFilter,
    )
    .sort(
      (left, right) =>
        statusPriority[left.status] - statusPriority[right.status] ||
        left.name.localeCompare(right.name),
    );
  const selectedMembers = members.filter((member) =>
    selectedIds.includes(member.id),
  );

  function toggleMember(memberId: number) {
    setSelectedIds((current) =>
      current.includes(memberId)
        ? current.filter((id) => id !== memberId)
        : [...current, memberId],
    );
  }

  function changeStatus(member: CellMember) {
    setNotice(null);
    setWarning(null);
    setError(null);
    const nextStatus = member.status === "inactive" ? "active" : "inactive";
    statusMutation.mutate(
      { memberId: member.id, status: nextStatus },
      {
        onSuccess: (updated) =>
          setNotice(
            `${updated.name} is now ${statusLabels[updated.status].toLowerCase()}.`,
          ),
        onError: (mutationError) =>
          setError(
            apiErrorMessage(
              mutationError,
              "The member status could not be changed.",
            ),
          ),
      },
    );
  }

  function confirmTransfer() {
    const targetId = Number(targetCellId);
    setError(null);
    transferMutation.mutate(
      { targetCellGroupId: targetId, memberIds: selectedIds },
      {
        onSuccess: (result) => {
          const retentionCount = result.retention_restarted_references.length;
          setNotice(
            `${result.transferred_count} ${
              result.transferred_count === 1 ? "member" : "members"
            } transferred successfully.${
              retentionCount
                ? ` Retention restarted for ${retentionCount} first-timer${
                    retentionCount === 1 ? "" : "s"
                  }.`
                : ""
            }`,
          );
          setWarning(result.capacity_warning);
          setSelectedIds([]);
          setTargetCellId("");
          setIsConfirmingTransfer(false);
        },
        onError: (mutationError) =>
          setError(
            apiErrorMessage(
              mutationError,
              "The selected members could not be transferred.",
            ),
          ),
      },
    );
  }

  const loading = groupQuery.isPending || rosterQuery.isPending;
  const failed = groupQuery.isError || rosterQuery.isError;

  return (
    <div>
      <Link
        to="/cell-groups"
        className="text-sm font-bold text-emerald-800 hover:underline"
      >
        ← Back to Cell Groups
      </Link>

      {loading && (
        <div role="status" className="mt-8 space-y-5">
          <div className="h-36 animate-pulse rounded-3xl bg-stone-200" />
          <div className="h-72 animate-pulse rounded-3xl bg-stone-200" />
          <span className="sr-only">Loading Cell Group roster…</span>
        </div>
      )}

      {failed && (
        <section className="mt-8 rounded-3xl border border-red-200 bg-red-50 p-8 text-center">
          <h1 className="font-serif text-3xl font-bold text-red-950">
            Roster unavailable
          </h1>
          <p role="alert" className="mt-3 text-red-800">
            {apiErrorMessage(
              groupQuery.error ?? rosterQuery.error,
              "This roster could not be loaded.",
            )}
          </p>
          <button
            type="button"
            onClick={() => {
              void groupQuery.refetch();
              void rosterQuery.refetch();
            }}
            className="mt-6 rounded-full bg-red-800 px-6 py-3 font-semibold text-white"
          >
            Try again
          </button>
        </section>
      )}

      {groupQuery.data && rosterQuery.isSuccess && (
        <>
          <header className="mt-6 rounded-[2rem] bg-emerald-950 p-6 text-white md:p-8">
            <div className="flex flex-wrap items-end justify-between gap-5">
              <div>
                <p className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-300">
                  Cell Group roster
                </p>
                <h1 className="mt-2 font-serif text-4xl font-bold">
                  {groupQuery.data.name}
                </h1>
                <p className="mt-3 max-w-2xl text-emerald-100">
                  Led by {personName(groupQuery.data.leader)}
                  {groupQuery.data.area_leader
                    ? ` · Area Leader ${personName(groupQuery.data.area_leader)}`
                    : ""}
                </p>
                <p className="mt-2 text-sm text-emerald-200">
                  {groupQuery.data.location} ·{" "}
                  {groupQuery.data.meeting_day.charAt(0).toUpperCase() +
                    groupQuery.data.meeting_day.slice(1)}{" "}
                  at {formatMeetingTime(groupQuery.data.meeting_time)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="rounded-2xl bg-white/10 px-5 py-3 text-center">
                  <span className="block font-serif text-3xl font-bold">
                    {members.length}
                  </span>
                  <span className="text-xs font-bold uppercase tracking-wide text-emerald-200">
                    Current members
                  </span>
                  {groupQuery.data.capacity !== null && (
                    <span className="mt-1 block text-xs text-emerald-200">
                      Capacity {groupQuery.data.capacity}
                    </span>
                  )}
                </div>
                <Link
                  to={`/attendance?cell_group=${cellGroupId}`}
                  className="rounded-full border border-white/40 px-5 py-3 font-bold text-white hover:bg-white/10"
                >
                  Take attendance
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setNotice(null);
                    setError(null);
                    setIsAddOpen(true);
                  }}
                  className="rounded-full bg-white px-5 py-3 font-bold text-emerald-950"
                >
                  Add member
                </button>
              </div>
            </div>
          </header>

          {(notice || warning || error) && (
            <div className="mt-6 space-y-3">
              {notice && (
                <p role="status" className="rounded-2xl bg-emerald-50 px-5 py-4 text-emerald-900">
                  {notice}
                </p>
              )}
              {warning && (
                <p role="status" className="rounded-2xl bg-amber-50 px-5 py-4 text-amber-900">
                  {warning}
                </p>
              )}
              {error && (
                <p role="alert" className="rounded-2xl bg-red-50 px-5 py-4 text-red-800">
                  {error}
                </p>
              )}
            </div>
          )}

          {members.length > 0 && (
            <section
              aria-labelledby="roster-status-title"
              className="mt-6 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2
                    id="roster-status-title"
                    className="font-serif text-2xl font-bold"
                  >
                    Member status
                  </h2>
                  <p className="mt-1 text-sm text-stone-600">
                    Sorted by care priority, then alphabetically.
                  </p>
                </div>
                <div
                  role="group"
                  aria-label="Filter roster by status"
                  className="flex flex-wrap gap-2"
                >
                  {statusFilterOptions.map((option) => {
                    const count =
                      option.value === "all"
                        ? members.length
                        : statusCounts[option.value];
                    const selected = statusFilter === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setStatusFilter(option.value)}
                        className={`rounded-full px-4 py-2 text-sm font-bold transition ${
                          selected
                            ? "bg-emerald-800 text-white"
                            : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                        }`}
                      >
                        {option.label}{" "}
                        <span
                          className={
                            selected ? "text-emerald-100" : "text-stone-500"
                          }
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {canTransfer && members.length > 0 && (
            <section className="mt-6 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-end gap-4">
                <div className="min-w-56 flex-1">
                  <label htmlFor="transfer-target" className="text-sm font-semibold">
                    Transfer selected members to
                  </label>
                  <select
                    id="transfer-target"
                    value={targetCellId}
                    onChange={(event) => setTargetCellId(event.target.value)}
                    className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3"
                  >
                    <option value="">Select a target Cell Group</option>
                    {targetCells.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  disabled={selectedIds.length === 0 || !targetCellId}
                  onClick={() => setIsConfirmingTransfer(true)}
                  className="rounded-full bg-amber-600 px-5 py-3 font-bold text-white disabled:opacity-50"
                >
                  Review transfer ({selectedIds.length})
                </button>
              </div>
            </section>
          )}

          {members.length === 0 ? (
            <section className="mt-6 rounded-3xl border border-dashed border-stone-300 bg-white p-12 text-center">
              <h2 className="font-serif text-2xl font-bold">No members yet</h2>
              <p className="mt-3 text-stone-600">
                Add an existing member or assign a first-timer to this cell.
              </p>
            </section>
          ) : visibleMembers.length === 0 ? (
            <section className="mt-6 rounded-3xl border border-dashed border-stone-300 bg-white p-12 text-center">
              <h2 className="font-serif text-2xl font-bold">
                No {statusFilter === "at_risk" ? "At-Risk" : statusLabels[statusFilter as CellMemberStatus]} members
              </h2>
              <p className="mt-3 text-stone-600">
                Choose another status to see members on this roster.
              </p>
              <button
                type="button"
                onClick={() => setStatusFilter("all")}
                className="mt-5 rounded-full bg-emerald-700 px-5 py-3 font-bold text-white"
              >
                Show all members
              </button>
            </section>
          ) : (
            <section className="mt-6 overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[52rem] text-left">
                  <thead className="bg-stone-100 text-xs uppercase tracking-[0.12em] text-stone-500">
                    <tr>
                      {canTransfer && <th className="px-5 py-4">Select</th>}
                      <th className="px-5 py-4">Member</th>
                      <th className="px-5 py-4">Status</th>
                      <th className="px-5 py-4">Joined</th>
                      <th className="px-5 py-4">Current assignment</th>
                      <th className="px-5 py-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleMembers.map((member) => (
                      <tr key={member.id} className="border-t border-stone-200">
                        {canTransfer && (
                          <td className="px-5 py-5">
                            <input
                              type="checkbox"
                              aria-label={`Select ${member.name}`}
                              checked={selectedIds.includes(member.id)}
                              onChange={() => toggleMember(member.id)}
                              className="size-5 accent-emerald-700"
                            />
                          </td>
                        )}
                        <td className="px-5 py-5">
                          <Link
                            to={`/members/${member.id}`}
                            className="font-bold text-stone-900 hover:text-emerald-800 hover:underline"
                          >
                            {member.name}
                          </Link>
                          <p className="mt-1 text-sm text-stone-500">
                            {member.phone || "No phone recorded"}
                          </p>
                          {member.show_first_timer_badge && (
                            <span className="mt-2 inline-flex rounded-full bg-sky-100 px-2.5 py-1 text-xs font-bold text-sky-900">
                              First Timer
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-5">
                          <span
                            className={`rounded-full px-3 py-1.5 text-xs font-bold ${statusStyles[member.status]}`}
                          >
                            {statusLabels[member.status]}
                          </span>
                        </td>
                        <td className="px-5 py-5 text-sm text-stone-700">
                          {dateFormatter.format(new Date(member.joined_date))}
                        </td>
                        <td className="px-5 py-5 text-sm text-stone-700">
                          {member.current_membership
                            ? dateFormatter.format(
                                new Date(
                                  member.current_membership.retention_started_at,
                                ),
                              )
                            : "—"}
                        </td>
                        <td className="px-5 py-5 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Link
                              to={`/members/${member.id}`}
                              className="rounded-full border border-stone-300 px-4 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100"
                            >
                              View care
                            </Link>
                            <button
                              type="button"
                              disabled={statusMutation.isPending}
                              onClick={() => changeStatus(member)}
                              className={`rounded-full px-4 py-2 text-xs font-bold disabled:opacity-50 ${
                                member.status === "inactive"
                                  ? "bg-emerald-700 text-white"
                                  : "text-red-700 hover:bg-red-50"
                              }`}
                            >
                              {member.status === "inactive"
                                ? "Reactivate"
                                : "Mark inactive"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {isAddOpen && (
        <AddMemberDialog
          cellGroupId={cellGroupId}
          onClose={() => setIsAddOpen(false)}
          onCreated={(member) => {
            setIsAddOpen(false);
            setNotice(`${member.name} was added to the roster.`);
          }}
        />
      )}

      {isConfirmingTransfer && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/55 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="transfer-title"
            className="w-full max-w-lg rounded-[2rem] bg-white p-7 shadow-2xl"
          >
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700">
              Confirm movement
            </p>
            <h2 id="transfer-title" className="mt-2 font-serif text-3xl font-bold">
              Transfer {selectedIds.length}{" "}
              {selectedIds.length === 1 ? "member" : "members"}?
            </h2>
            <p className="mt-4 leading-7 text-stone-600">
              Move {selectedMembers.map((member) => member.name).join(", ")} to{" "}
              {targetCells.find((group) => group.id === Number(targetCellId))?.name}.
              First-timer retention will restart in the new cell.
            </p>
            <p className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Capacity never blocks a valid transfer. Any capacity warning will be
              shown after completion.
            </p>
            <div className="mt-7 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsConfirmingTransfer(false)}
                disabled={transferMutation.isPending}
                className="rounded-full border border-stone-300 px-5 py-3 font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmTransfer}
                disabled={transferMutation.isPending}
                className="rounded-full bg-amber-600 px-5 py-3 font-bold text-white disabled:opacity-60"
              >
                {transferMutation.isPending ? "Transferring…" : "Confirm transfer"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
