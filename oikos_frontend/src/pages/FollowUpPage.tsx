import { useMemo, useState, type FormEvent } from "react";

import { useCellGroups } from "../hooks/useCellGroups";
import type {
  FirstTimerListFilters,
  FirstTimerSummary,
  FollowUpStage,
} from "../api/firstTimers";
import { useAuth } from "../auth/AuthContext";
import { FollowUpDetailPanel } from "../components/followup/FollowUpDetailPanel";
import { FOLLOW_UP_STAGES } from "../components/followup/stages";
import { useFirstTimers } from "../hooks/useFirstTimers";

type OverdueFilter = "all" | "overdue" | "current";

interface FilterForm {
  serviceDateFrom: string;
  serviceDateTo: string;
  overdue: OverdueFilter;
  cellGroupId: string;
}

const emptyFilters: FilterForm = {
  serviceDateFrom: "",
  serviceDateTo: "",
  overdue: "all",
  cellGroupId: "",
};

const dateFormatter = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
});

export function FollowUpPage() {
  const { user } = useAuth();
  const [filterForm, setFilterForm] = useState<FilterForm>(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState<FirstTimerListFilters>({});
  const [activeMobileStage, setActiveMobileStage] =
    useState<FollowUpStage>("new");
  const [selectedReference, setSelectedReference] = useState<string | null>(null);
  const pipelineQuery = useFirstTimers(appliedFilters);
  const cellGroupsQuery = useCellGroups();

  const firstTimers = useMemo(
    () => pipelineQuery.data?.pages.flatMap((page) => page.results) ?? [],
    [pipelineQuery.data],
  );
  const totalCount = pipelineQuery.data?.pages[0]?.count ?? 0;
  const isManagementRole =
    user?.role === "admin" ||
    user?.role === "coordinator" ||
    user?.role === "membership_lead" ||
    user?.role === "call_centre_member";
  const isLeaderRole =
    user?.role === "cell_leader" || user?.role === "area_leader";
  const hasFilters = Object.keys(appliedFilters).length > 0;

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedFilters({
      serviceDateFrom: filterForm.serviceDateFrom || undefined,
      serviceDateTo: filterForm.serviceDateTo || undefined,
      overdue:
        filterForm.overdue === "all"
          ? undefined
          : filterForm.overdue === "overdue",
      cellGroupId: filterForm.cellGroupId
        ? Number(filterForm.cellGroupId)
        : undefined,
    });
  }

  function clearFilters() {
    setFilterForm(emptyFilters);
    setAppliedFilters({});
  }

  return (
    <>
      <div>
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-700">
              Care workflow
            </p>
            <h1 className="mt-2 font-serif text-4xl font-bold text-stone-950">
              Follow-up pipeline
            </h1>
            <p className="mt-3 max-w-2xl leading-7 text-stone-600">
              See every first-timer’s next step, record contact, and keep the welcome
              journey moving.
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white px-5 py-3 text-right shadow-sm">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-stone-500">
              Pipeline total
            </p>
            <p className="mt-1 font-serif text-3xl font-bold text-emerald-800">
              {pipelineQuery.isPending ? "—" : totalCount}
            </p>
          </div>
        </div>

        <form
          onSubmit={applyFilters}
          className="mt-7 grid gap-4 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm md:grid-cols-2 md:items-end xl:grid-cols-[1fr_1fr_1fr_1fr_auto]"
        >
          <div>
            <label htmlFor="pipeline-date-from" className="text-sm font-semibold">
              Service date from
            </label>
            <input
              id="pipeline-date-from"
              type="date"
              value={filterForm.serviceDateFrom}
              onChange={(event) =>
                setFilterForm((current) => ({
                  ...current,
                  serviceDateFrom: event.target.value,
                }))
              }
              className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
            />
          </div>
          <div>
            <label htmlFor="pipeline-date-to" className="text-sm font-semibold">
              Service date to
            </label>
            <input
              id="pipeline-date-to"
              type="date"
              value={filterForm.serviceDateTo}
              onChange={(event) =>
                setFilterForm((current) => ({
                  ...current,
                  serviceDateTo: event.target.value,
                }))
              }
              className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
            />
          </div>
          <div>
            <label htmlFor="pipeline-cell-group" className="text-sm font-semibold">
              Cell Group
            </label>
            <select
              id="pipeline-cell-group"
              value={filterForm.cellGroupId}
              disabled={cellGroupsQuery.isPending}
              onChange={(event) =>
                setFilterForm((current) => ({
                  ...current,
                  cellGroupId: event.target.value,
                }))
              }
              className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100 disabled:bg-stone-100"
            >
              <option value="">
                {cellGroupsQuery.isPending ? "Loading Cell Groups…" : "All Cell Groups"}
              </option>
              {(cellGroupsQuery.data ?? []).map((cellGroup) => (
                <option key={cellGroup.id} value={cellGroup.id}>
                  {cellGroup.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="pipeline-overdue" className="text-sm font-semibold">
              Follow-up status
            </label>
            <select
              id="pipeline-overdue"
              value={filterForm.overdue}
              onChange={(event) =>
                setFilterForm((current) => ({
                  ...current,
                  overdue: event.target.value as OverdueFilter,
                }))
              }
              className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
            >
              <option value="all">All records</option>
              <option value="overdue">Overdue only</option>
              <option value="current">Current only</option>
            </select>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="min-h-12 flex-1 rounded-full bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800"
            >
              Apply filters
            </button>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="min-h-12 rounded-full border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-700"
              >
                Clear
              </button>
            )}
          </div>
        </form>

        {pipelineQuery.isPending && <PipelineSkeleton />}

        {pipelineQuery.isError && (
          <section className="mt-8 rounded-3xl border border-red-200 bg-red-50 px-6 py-10 text-center">
            <h2 className="font-serif text-2xl font-bold text-red-950">
              The pipeline could not be loaded
            </h2>
            <p role="alert" className="mt-3 text-red-800">
              Check your connection and try again.
            </p>
            <button
              type="button"
              onClick={() => void pipelineQuery.refetch()}
              className="mt-6 rounded-full bg-red-800 px-6 py-3 font-semibold text-white"
            >
              Try again
            </button>
          </section>
        )}

        {pipelineQuery.isSuccess && firstTimers.length === 0 && (
          <section className="mt-8 rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-emerald-100 text-xl font-bold text-emerald-800">
              0
            </span>
            <h2 className="mt-5 font-serif text-2xl font-bold">
              {hasFilters
                ? "No first-timers match these filters"
                : isLeaderRole
                  ? "No first-timers are assigned to your cells yet"
                  : "No first-timers in the pipeline yet"}
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-stone-600">
              {hasFilters
                ? "Clear or adjust the filters to see other pipeline records."
                : isLeaderRole
                  ? "Assigned first-timers will appear here when Cell Group integration is active."
                  : "New public intake submissions will appear here automatically."}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-6 rounded-full bg-emerald-700 px-6 py-3 font-semibold text-white"
              >
                Clear filters
              </button>
            )}
          </section>
        )}

        {pipelineQuery.isSuccess && firstTimers.length > 0 && (
          <>
            <div
              className="mt-8 flex gap-2 overflow-x-auto pb-2 lg:hidden"
              role="tablist"
              aria-label="Follow-up stages"
            >
              {FOLLOW_UP_STAGES.map((stage) => {
                const count = firstTimers.filter(
                  (item) => item.follow_up.stage === stage.value,
                ).length;
                return (
                  <button
                    key={stage.value}
                    type="button"
                    role="tab"
                    aria-selected={activeMobileStage === stage.value}
                    onClick={() => setActiveMobileStage(stage.value)}
                    className={`shrink-0 rounded-full px-4 py-2.5 text-sm font-semibold transition ${
                      activeMobileStage === stage.value
                        ? "bg-emerald-800 text-white"
                        : "border border-stone-300 bg-white text-stone-700"
                    }`}
                  >
                    {stage.label} ({count})
                  </button>
                );
              })}
            </div>

            <div className="mt-5 lg:hidden">
              <StageColumn
                stage={activeMobileStage}
                firstTimers={firstTimers}
                onSelect={setSelectedReference}
                testId="mobile-stage-column"
              />
            </div>

            <div className="mt-8 hidden gap-4 overflow-x-auto pb-5 lg:flex">
              {FOLLOW_UP_STAGES.map((stage) => (
                <StageColumn
                  key={stage.value}
                  stage={stage.value}
                  firstTimers={firstTimers}
                  onSelect={setSelectedReference}
                  testId={`stage-column-${stage.value}`}
                />
              ))}
            </div>

            {pipelineQuery.hasNextPage && (
              <div className="mt-3 text-center">
                <p className="text-sm text-stone-500">
                  Showing {firstTimers.length} of {totalCount}
                </p>
                <button
                  type="button"
                  disabled={pipelineQuery.isFetchingNextPage}
                  onClick={() => void pipelineQuery.fetchNextPage()}
                  className="mt-3 rounded-full border border-emerald-700 bg-white px-6 py-3 font-semibold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-60"
                >
                  {pipelineQuery.isFetchingNextPage
                    ? "Loading more…"
                    : "Load more first-timers"}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {selectedReference && (
        <FollowUpDetailPanel
          reference={selectedReference}
          canTransition={isManagementRole}
          canWriteNotes={Boolean(isManagementRole || isLeaderRole)}
          canAssign={Boolean(isManagementRole)}
          canIntegrate={Boolean(
            user?.role === "admin" ||
              user?.role === "coordinator" ||
              user?.role === "membership_lead",
          )}
          canViewCellActivity={Boolean(
            user && user.role !== "call_centre_member",
          )}
          cellActivityReadOnly={user?.role === "membership_lead"}
          cellGroups={cellGroupsQuery.data ?? []}
          onClose={() => setSelectedReference(null)}
        />
      )}
    </>
  );
}

function PipelineSkeleton() {
  return (
    <div className="mt-8 flex gap-4 overflow-hidden" role="status">
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          className="h-72 min-w-72 flex-1 animate-pulse rounded-3xl bg-stone-200"
        />
      ))}
      <span className="sr-only">Loading follow-up pipeline…</span>
    </div>
  );
}

function StageColumn({
  stage,
  firstTimers,
  onSelect,
  testId,
}: {
  stage: FollowUpStage;
  firstTimers: FirstTimerSummary[];
  onSelect: (reference: string) => void;
  testId: string;
}) {
  const config = FOLLOW_UP_STAGES.find((item) => item.value === stage)!;
  const records = firstTimers.filter((item) => item.follow_up.stage === stage);

  return (
    <section
      data-testid={testId}
      className={`min-w-72 flex-1 rounded-3xl border border-stone-200 border-t-4 bg-stone-100 p-3 ${config.accent}`}
    >
      <div className="flex items-center justify-between px-2 py-2">
        <h2 className="font-serif text-lg font-bold text-stone-900">{config.label}</h2>
        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${config.badge}`}>
          {records.length}
        </span>
      </div>
      <div className="mt-2 space-y-3">
        {records.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-stone-300 px-4 py-7 text-center text-sm text-stone-500">
            No one in this stage
          </p>
        ) : (
          records.map((firstTimer) => (
            <article
              key={firstTimer.reference}
              className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate font-bold text-stone-950">
                    {firstTimer.name}
                  </h3>
                  <a
                    href={`tel:${firstTimer.phone}`}
                    className="mt-1 block text-sm font-semibold text-emerald-800"
                  >
                    {firstTimer.phone}
                  </a>
                </div>
                {firstTimer.follow_up.overdue && (
                  <span className="shrink-0 rounded-full bg-red-100 px-2 py-1 text-[0.68rem] font-bold uppercase tracking-wide text-red-800">
                    Overdue
                  </span>
                )}
              </div>
              <div className="mt-4 flex items-end justify-between gap-3 border-t border-stone-100 pt-3">
                <div className="text-xs text-stone-500">
                  <p>{dateFormatter.format(new Date(firstTimer.service_date))}</p>
                  <p className="mt-1 text-stone-600">
                    {firstTimer.cell_group?.name ?? "Not assigned"}
                  </p>
                  <p className="mt-1 font-semibold text-stone-700">
                    {firstTimer.follow_up.days_in_stage}{" "}
                    {firstTimer.follow_up.days_in_stage === 1 ? "day" : "days"} here
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelect(firstTimer.reference)}
                  className="rounded-full bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
                  aria-label={`View follow-up details for ${firstTimer.name}`}
                >
                  View
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
