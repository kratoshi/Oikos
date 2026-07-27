import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { apiErrorMessage, apiFieldErrors } from "../../api/errors";
import type { AssignmentResult, CellGroup } from "../../api/cellGroups";
import type { FirstTimerDetail, FollowUpStage } from "../../api/firstTimers";
import type { CellMemberStatus } from "../../api/cellGroups";
import { MemberActivityTimeline } from "../care/MemberActivityTimeline";
import { useAssignFirstTimer } from "../../hooks/useCellGroups";
import { useFirstTimerCellActivity } from "../../hooks/useMemberCare";
import {
  useAddFollowUpNote,
  useFirstTimer,
  useIntegrateFirstTimer,
  useUpdateFollowUpStage,
} from "../../hooks/useFirstTimers";
import { FOLLOW_UP_STAGES, RELATIONSHIP_STAGES } from "./stages";

interface FollowUpDetailPanelProps {
  reference: string;
  canTransition: boolean;
  canWriteNotes: boolean;
  canAssign: boolean;
  canIntegrate: boolean;
  canViewCellActivity: boolean;
  cellActivityReadOnly: boolean;
  cellGroups: CellGroup[];
  onClose: () => void;
}

const dateFormatter = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
});
const dateTimeFormatter = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
  timeStyle: "short",
});
const cellStatusLabels: Record<CellMemberStatus, string> = {
  active: "Active",
  at_risk: "At-Risk",
  critical: "Critical",
  inactive: "Inactive",
};

function formatDate(value: string) {
  return dateFormatter.format(new Date(value));
}

function formatDateTime(value: string) {
  return dateTimeFormatter.format(new Date(value));
}

function valueOrDash(value: string) {
  return value || "—";
}

export function FollowUpDetailPanel({
  reference,
  canTransition,
  canWriteNotes,
  canAssign,
  canIntegrate,
  canViewCellActivity,
  cellActivityReadOnly,
  cellGroups,
  onClose,
}: FollowUpDetailPanelProps) {
  const detailQuery = useFirstTimer(reference);
  const stageMutation = useUpdateFollowUpStage();
  const noteMutation = useAddFollowUpNote();
  const assignmentMutation = useAssignFirstTimer();
  const integrationMutation = useIntegrateFirstTimer();
  const cellActivityQuery = useFirstTimerCellActivity(
    reference,
    Boolean(canViewCellActivity && detailQuery.data?.cell_group),
  );
  const [noteBody, setNoteBody] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [targetCellId, setTargetCellId] = useState("");
  const [confirmingAssignment, setConfirmingAssignment] = useState(false);
  const [confirmingIntegration, setConfirmingIntegration] = useState(false);
  const [assignmentResult, setAssignmentResult] =
    useState<AssignmentResult | null>(null);
  const [relationshipError, setRelationshipError] = useState<string | null>(null);

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  useEffect(() => {
    setTargetCellId(
      detailQuery.data?.cell_group
        ? String(detailQuery.data.cell_group.id)
        : "",
    );
  }, [detailQuery.data?.cell_group]);

  function changeStage(detail: FirstTimerDetail, stage: FollowUpStage) {
    if (stage === detail.follow_up.stage) return;
    stageMutation.mutate({
      followUpId: detail.follow_up.id,
      reference: detail.reference,
      stage,
    });
  }

  function submitNote(event: FormEvent<HTMLFormElement>, detail: FirstTimerDetail) {
    event.preventDefault();
    const body = noteBody.trim();
    setNoteError(null);
    if (!body) {
      setNoteError("Write a note before adding it.");
      return;
    }
    noteMutation.mutate(
      {
        followUpId: detail.follow_up.id,
        reference: detail.reference,
        body,
      },
      {
        onSuccess: () => setNoteBody(""),
        onError: (error) => {
          const fieldError = apiFieldErrors(error).body;
          setNoteError(
            fieldError ??
              apiErrorMessage(error, "The note could not be added. Please try again."),
          );
        },
      },
    );
  }

  function confirmAssignment(detail: FirstTimerDetail) {
    const cellGroupId = Number(targetCellId);
    setRelationshipError(null);
    setAssignmentResult(null);
    assignmentMutation.mutate(
      {
        cellGroupId,
        firstTimerReference: detail.reference,
      },
      {
        onSuccess: (result) => {
          setAssignmentResult(result);
          setConfirmingAssignment(false);
        },
        onError: (error) =>
          setRelationshipError(
            apiErrorMessage(
              error,
              "The first-timer could not be assigned to this Cell Group.",
            ),
          ),
      },
    );
  }

  function confirmIntegration(detail: FirstTimerDetail) {
    setRelationshipError(null);
    integrationMutation.mutate(detail.reference, {
      onSuccess: () => {
        setConfirmingIntegration(false);
        setAssignmentResult(null);
      },
      onError: (error) =>
        setRelationshipError(
          apiErrorMessage(
            error,
            "This first-timer could not be marked Integrated.",
          ),
        ),
    });
  }

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        aria-label="Close first-timer details"
        className="absolute inset-0 bg-stone-950/50 backdrop-blur-sm"
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="follow-up-detail-title"
        className="absolute inset-y-0 right-0 w-full max-w-2xl overflow-y-auto bg-stone-50 shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-stone-200 bg-white/95 px-5 py-4 backdrop-blur sm:px-7">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">
              Follow-up detail
            </p>
            <h2
              id="follow-up-detail-title"
              className="mt-1 font-serif text-2xl font-bold text-stone-950"
            >
              {detailQuery.data?.name ?? "First-timer"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-11 place-items-center rounded-2xl border border-stone-200 bg-white text-xl text-stone-700 transition hover:bg-stone-100"
            aria-label="Close panel"
          >
            ×
          </button>
        </div>

        {detailQuery.isPending && (
          <div className="space-y-4 px-5 py-8 sm:px-7" role="status">
            <div className="h-28 animate-pulse rounded-3xl bg-stone-200" />
            <div className="h-52 animate-pulse rounded-3xl bg-stone-200" />
            <span className="sr-only">Loading first-timer details…</span>
          </div>
        )}

        {detailQuery.isError && (
          <div className="px-5 py-10 text-center sm:px-7">
            <h3 className="font-serif text-2xl font-bold">Details unavailable</h3>
            <p role="alert" className="mt-3 text-stone-600">
              We couldn’t load this first-timer’s details.
            </p>
            <button
              type="button"
              onClick={() => void detailQuery.refetch()}
              className="mt-6 rounded-full bg-emerald-700 px-6 py-3 font-semibold text-white"
            >
              Try again
            </button>
          </div>
        )}

        {detailQuery.data && (
          <div className="space-y-6 px-5 py-6 sm:px-7 sm:py-8">
            <section className="rounded-3xl bg-emerald-950 p-6 text-white">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-sm text-emerald-200">Current stage</p>
                  <p className="mt-1 font-serif text-3xl font-bold">
                    {detailQuery.data.follow_up.stage_display}
                  </p>
                  <p className="mt-2 text-sm text-emerald-100">
                    {detailQuery.data.follow_up.days_in_stage}{" "}
                    {detailQuery.data.follow_up.days_in_stage === 1 ? "day" : "days"} in
                    this stage
                  </p>
                </div>
                {detailQuery.data.follow_up.overdue && (
                  <span className="rounded-full bg-red-100 px-3 py-1.5 text-xs font-bold text-red-800">
                    Follow-up overdue
                  </span>
                )}
              </div>

              {canTransition ? (
                <div className="mt-6">
                  <label
                    htmlFor="follow-up-stage"
                    className="text-sm font-semibold text-emerald-50"
                  >
                    Move to stage
                  </label>
                  <select
                    id="follow-up-stage"
                    value={detailQuery.data.follow_up.stage}
                    disabled={stageMutation.isPending}
                    onChange={(event) =>
                      changeStage(
                        detailQuery.data,
                        event.target.value as FollowUpStage,
                      )
                    }
                    className="mt-2 w-full rounded-2xl border border-emerald-700 bg-white px-4 py-3 text-stone-900 outline-none focus:ring-4 focus:ring-emerald-500/30 disabled:opacity-60"
                  >
                    {FOLLOW_UP_STAGES.map((stage) => (
                      <option
                        key={stage.value}
                        value={stage.value}
                        disabled={RELATIONSHIP_STAGES.includes(stage.value)}
                      >
                        {stage.label}
                        {RELATIONSHIP_STAGES.includes(stage.value)
                          ? " — use Cell Group flow"
                          : ""}
                      </option>
                    ))}
                  </select>
                  {stageMutation.isPending && (
                    <p className="mt-2 text-sm text-emerald-100">
                      Updating stage…
                    </p>
                  )}
                  {stageMutation.isError && (
                    <p role="alert" className="mt-2 text-sm text-red-200">
                      {apiErrorMessage(
                        stageMutation.error,
                        "The stage could not be updated.",
                      )}
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-6 rounded-2xl bg-white/10 px-4 py-3 text-sm text-emerald-50">
                  Pipeline stage changes are managed by the Membership Team.
                </p>
              )}
            </section>

            {canViewCellActivity && detailQuery.data.cell_group && (
              <section className="rounded-3xl border border-stone-200 bg-white p-6">
                <p className="text-sm font-bold uppercase tracking-[0.16em] text-sky-700">
                  Cell ministry activity
                </p>
                <h3 className="mt-2 font-serif text-2xl font-bold">
                  Attendance and welfare
                </h3>

                {cellActivityQuery.isPending && (
                  <div role="status" className="mt-5 space-y-3">
                    <div className="h-20 animate-pulse rounded-2xl bg-stone-200" />
                    <div className="h-32 animate-pulse rounded-2xl bg-stone-200" />
                    <span className="sr-only">Loading cell activity…</span>
                  </div>
                )}

                {cellActivityQuery.isError && (
                  <div className="mt-5 rounded-2xl bg-red-50 p-4">
                    <p role="alert" className="text-sm text-red-800">
                      {apiErrorMessage(
                        cellActivityQuery.error,
                        "Cell activity could not be loaded.",
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() => void cellActivityQuery.refetch()}
                      className="mt-3 text-sm font-bold text-red-800 underline"
                    >
                      Try again
                    </button>
                  </div>
                )}

                {cellActivityQuery.data && (
                  <>
                    <div className="mt-5 flex flex-wrap items-center gap-2">
                      {cellActivityQuery.data.current_status && (
                        <span className="rounded-full bg-stone-100 px-3 py-1.5 text-xs font-bold text-stone-700">
                          {
                            cellStatusLabels[
                              cellActivityQuery.data.current_status
                            ]
                          }
                        </span>
                      )}
                      <span className="rounded-full bg-sky-100 px-3 py-1.5 text-xs font-bold text-sky-900">
                        {cellActivityQuery.data.is_retained
                          ? "Retained"
                          : "Retention in progress"}
                      </span>
                    </div>

                    {cellActivityQuery.data.limited_to_first_four_meetings && (
                      <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
                        {cellActivityQuery.data.window_closed
                          ? "Cell ministry handoff complete. This read-only view is capped at the first four submitted meetings after assignment."
                          : "Membership Lead read-only window: activity remains visible until the fourth submitted meeting after assignment."}
                      </p>
                    )}

                    <div className="mt-5">
                      <MemberActivityTimeline
                        attendance={cellActivityQuery.data.attendance}
                        statusTransitions={
                          cellActivityQuery.data.status_transitions
                        }
                        checkIns={cellActivityQuery.data.check_ins}
                      />
                    </div>

                    {!cellActivityReadOnly && (
                      <Link
                        to={`/members/${cellActivityQuery.data.member.id}`}
                        className="mt-5 inline-flex font-bold text-emerald-800 hover:underline"
                      >
                        Open full member care profile →
                      </Link>
                    )}
                  </>
                )}
              </section>
            )}

            <section className="rounded-3xl border border-stone-200 bg-white p-6">
              <p className="text-sm font-bold uppercase tracking-[0.16em] text-emerald-700">
                Cell integration
              </p>
              <h3 className="mt-2 font-serif text-2xl font-bold">
                Community assignment
              </h3>
              <p className="mt-3 text-stone-600">
                Current Cell Group:{" "}
                <strong className="text-stone-900">
                  {detailQuery.data.cell_group?.name ?? "Not assigned"}
                </strong>
              </p>

              {canAssign &&
                detailQuery.data.follow_up.stage !== "integrated" && (
                  <div className="mt-5 rounded-2xl bg-stone-100 p-4">
                    <label
                      htmlFor="assignment-cell-group"
                      className="text-sm font-semibold"
                    >
                      {detailQuery.data.cell_group
                        ? "Reassign to Cell Group"
                        : "Assign to Cell Group"}
                    </label>
                    <select
                      id="assignment-cell-group"
                      value={targetCellId}
                      onChange={(event) => {
                        setTargetCellId(event.target.value);
                        setConfirmingAssignment(false);
                        setRelationshipError(null);
                        setAssignmentResult(null);
                      }}
                      className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3"
                    >
                      <option value="">Select a Cell Group</option>
                      {cellGroups.map((cellGroup) => (
                        <option key={cellGroup.id} value={cellGroup.id}>
                          {cellGroup.name}
                        </option>
                      ))}
                    </select>
                    {!confirmingAssignment ? (
                      <button
                        type="button"
                        disabled={
                          !targetCellId ||
                          Number(targetCellId) ===
                            detailQuery.data.cell_group?.id
                        }
                        onClick={() => setConfirmingAssignment(true)}
                        className="mt-3 rounded-full bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                      >
                        {detailQuery.data.cell_group
                          ? "Review reassignment"
                          : "Review assignment"}
                      </button>
                    ) : (
                      <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                        <p className="text-sm leading-6 text-amber-950">
                          Confirm assignment to{" "}
                          <strong>
                            {
                              cellGroups.find(
                                (cellGroup) =>
                                  cellGroup.id === Number(targetCellId),
                              )?.name
                            }
                          </strong>
                          . Reassignment restarts the four-meeting retention
                          sequence.
                        </p>
                        <div className="mt-3 flex gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmingAssignment(false)}
                            disabled={assignmentMutation.isPending}
                            className="rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              confirmAssignment(detailQuery.data)
                            }
                            disabled={assignmentMutation.isPending}
                            className="rounded-full bg-amber-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
                          >
                            {assignmentMutation.isPending
                              ? "Assigning…"
                              : "Confirm assignment"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

              {canIntegrate &&
                detailQuery.data.cell_group &&
                detailQuery.data.follow_up.stage !== "integrated" && (
                  <div className="mt-4 border-t border-stone-200 pt-4">
                    {!confirmingIntegration ? (
                      <button
                        type="button"
                        onClick={() => setConfirmingIntegration(true)}
                        className="rounded-full border border-emerald-700 px-5 py-2.5 text-sm font-bold text-emerald-800"
                      >
                        Mark Integrated
                      </button>
                    ) : (
                      <div className="rounded-2xl bg-emerald-50 p-4">
                        <p className="text-sm text-emerald-950">
                          Confirm that {detailQuery.data.name} is now Integrated.
                        </p>
                        <div className="mt-3 flex gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmingIntegration(false)}
                            disabled={integrationMutation.isPending}
                            className="rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              confirmIntegration(detailQuery.data)
                            }
                            disabled={integrationMutation.isPending}
                            className="rounded-full bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
                          >
                            {integrationMutation.isPending
                              ? "Integrating…"
                              : "Confirm Integration"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

              {assignmentResult && (
                <div className="mt-4 space-y-2">
                  <p role="status" className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                    {assignmentResult.reassigned
                      ? "Reassignment completed. The retention sequence restarted."
                      : "Assignment completed successfully."}
                  </p>
                  {assignmentResult.capacity_warning && (
                    <p role="status" className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
                      {assignmentResult.capacity_warning}
                    </p>
                  )}
                </div>
              )}
              {relationshipError && (
                <p role="alert" className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800">
                  {relationshipError}
                </p>
              )}
            </section>

            <section className="rounded-3xl border border-stone-200 bg-white p-6">
              <h3 className="font-serif text-2xl font-bold">Contact and visit details</h3>
              <dl className="mt-5 grid gap-5 sm:grid-cols-2">
                <DetailValue label="Phone">
                  <a
                    href={`tel:${detailQuery.data.phone}`}
                    className="font-semibold text-emerald-800 underline decoration-emerald-300 underline-offset-4"
                  >
                    {detailQuery.data.phone}
                  </a>
                </DetailValue>
                <DetailValue label="Email">
                  {detailQuery.data.email ? (
                    <a
                      href={`mailto:${detailQuery.data.email}`}
                      className="break-all font-semibold text-emerald-800 underline decoration-emerald-300 underline-offset-4"
                    >
                      {detailQuery.data.email}
                    </a>
                  ) : (
                    "—"
                  )}
                </DetailValue>
                <DetailValue label="Service date">
                  {formatDate(detailQuery.data.service_date)}
                </DetailValue>
                <DetailValue label="Invited by">
                  {valueOrDash(detailQuery.data.invited_by)}
                </DetailValue>
                <DetailValue label="How they heard">
                  {valueOrDash(detailQuery.data.how_heard)}
                </DetailValue>
                <DetailValue label="Intake source">
                  {detailQuery.data.intake_source === "public_usher"
                    ? "Public usher form"
                    : "Authenticated staff"}
                </DetailValue>
                <div className="sm:col-span-2">
                  <DetailValue label="Address">
                    {valueOrDash(detailQuery.data.address)}
                  </DetailValue>
                </div>
              </dl>
            </section>

            <section className="rounded-3xl border border-stone-200 bg-white p-6">
              <div>
                <p className="text-sm font-bold uppercase tracking-[0.16em] text-emerald-700">
                  Activity timeline
                </p>
                <h3 className="mt-2 font-serif text-2xl font-bold">Follow-up notes</h3>
              </div>

              {canWriteNotes && (
                <form
                  className="mt-5 rounded-2xl bg-stone-100 p-4"
                  onSubmit={(event) => submitNote(event, detailQuery.data)}
                >
                  <label htmlFor="follow-up-note" className="text-sm font-semibold">
                    Add a note
                  </label>
                  <textarea
                    id="follow-up-note"
                    rows={3}
                    value={noteBody}
                    onChange={(event) => {
                      setNoteBody(event.target.value);
                      setNoteError(null);
                    }}
                    className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
                    placeholder="Record the latest contact or next step…"
                  />
                  {noteError && (
                    <p role="alert" className="mt-2 text-sm text-red-700">
                      {noteError}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={noteMutation.isPending}
                    className="mt-3 rounded-full bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {noteMutation.isPending ? "Adding note…" : "Add note"}
                  </button>
                </form>
              )}

              {detailQuery.data.follow_up.notes.length === 0 ? (
                <p className="mt-6 rounded-2xl border border-dashed border-stone-300 px-4 py-6 text-center text-sm text-stone-500">
                  No follow-up notes yet.
                </p>
              ) : (
                <ol className="mt-6 space-y-4">
                  {detailQuery.data.follow_up.notes.map((note) => (
                    <li
                      key={note.id}
                      className="relative rounded-2xl border border-stone-200 p-4"
                    >
                      <p className="whitespace-pre-wrap leading-6 text-stone-800">
                        {note.body}
                      </p>
                      <p className="mt-3 text-xs text-stone-500">
                        {note.authored_by.username} · {formatDateTime(note.created_at)}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        )}
      </aside>
    </div>
  );
}

function DetailValue({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs font-bold uppercase tracking-[0.14em] text-stone-500">
        {label}
      </dt>
      <dd className="mt-1.5 text-sm leading-6 text-stone-800">{children}</dd>
    </div>
  );
}
