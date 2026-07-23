import { useMemo, useState, type FormEvent } from "react";

import { apiErrorMessage, apiFieldErrors } from "../api/errors";
import type {
  InvitationRole,
  InvitationStatus,
  UserInvitation,
} from "../api/invitations";
import { useAuth } from "../auth/AuthContext";
import { ROLE_LABELS } from "../auth/roleAccess";
import {
  useCreateInvitation,
  useInvitations,
  useResendInvitation,
  useRevokeInvitation,
} from "../hooks/useInvitations";

const adminRoles: InvitationRole[] = [
  "coordinator",
  "membership_lead",
  "call_centre_member",
  "area_leader",
  "cell_leader",
];
const coordinatorRoles: InvitationRole[] = ["area_leader", "cell_leader"];
const membershipLeadRoles: InvitationRole[] = ["call_centre_member"];
const filters: Array<"all" | InvitationStatus> = [
  "pending",
  "accepted",
  "revoked",
  "expired",
  "all",
];

const statusStyles: Record<InvitationStatus, string> = {
  pending: "bg-amber-100 text-amber-900",
  accepted: "bg-emerald-100 text-emerald-900",
  revoked: "bg-stone-200 text-stone-700",
  expired: "bg-red-100 text-red-800",
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function InvitationRow({
  invitation,
  confirmingRevoke,
  onCancelRevoke,
  onConfirmRevoke,
  onRequestRevoke,
  onResend,
  resendPending,
  revokePending,
}: {
  invitation: UserInvitation;
  confirmingRevoke: boolean;
  onCancelRevoke: () => void;
  onConfirmRevoke: () => void;
  onRequestRevoke: () => void;
  onResend: () => void;
  resendPending: boolean;
  revokePending: boolean;
}) {
  return (
    <tr className="border-t border-stone-200 align-top">
      <td className="px-5 py-5">
        <p className="font-semibold text-stone-900">{invitation.email}</p>
        <p className="mt-1 text-xs text-stone-500">
          Invited by {invitation.invited_by.username}
        </p>
      </td>
      <td className="px-5 py-5 text-sm text-stone-700">{ROLE_LABELS[invitation.role]}</td>
      <td className="px-5 py-5">
        <span
          className={`inline-flex rounded-full px-3 py-1 text-xs font-bold capitalize ${statusStyles[invitation.status]}`}
        >
          {invitation.status}
        </span>
      </td>
      <td className="px-5 py-5 text-sm text-stone-600">
        {invitation.status === "pending"
          ? `Expires ${formatDate(invitation.expires_at)}`
          : invitation.accepted_at
            ? `Accepted ${formatDate(invitation.accepted_at)}`
            : `Created ${formatDate(invitation.created_at)}`}
      </td>
      <td className="px-5 py-5 text-right">
        {invitation.status === "pending" &&
          (confirmingRevoke ? (
            <div className="flex min-w-52 justify-end gap-2">
              <button
                type="button"
                onClick={onCancelRevoke}
                disabled={revokePending}
                className="rounded-full border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirmRevoke}
                disabled={revokePending}
                className="rounded-full bg-red-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                {revokePending ? "Revoking…" : "Confirm revoke"}
              </button>
            </div>
          ) : (
            <div className="flex min-w-40 justify-end gap-2">
              <button
                type="button"
                onClick={onResend}
                disabled={resendPending}
                className="rounded-full border border-emerald-700 px-3 py-2 text-xs font-semibold text-emerald-800 disabled:opacity-60"
              >
                {resendPending ? "Sending…" : "Resend"}
              </button>
              <button
                type="button"
                onClick={onRequestRevoke}
                className="rounded-full px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                Revoke
              </button>
            </div>
          ))}
      </td>
    </tr>
  );
}

export function InvitationManagementPage() {
  const { user } = useAuth();
  const allowedRoles =
    user?.role === "admin"
      ? adminRoles
      : user?.role === "membership_lead"
        ? membershipLeadRoles
        : coordinatorRoles;
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InvitationRole>(allowedRoles[0]);
  const [filter, setFilter] = useState<"all" | InvitationStatus>("pending");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmingRevokeId, setConfirmingRevokeId] = useState<number | null>(null);
  const invitationsQuery = useInvitations();
  const createMutation = useCreateInvitation();
  const resendMutation = useResendInvitation();
  const revokeMutation = useRevokeInvitation();

  const invitations = invitationsQuery.data ?? [];
  const visibleInvitations = useMemo(
    () =>
      filter === "all"
        ? invitations
        : invitations.filter((invitation) => invitation.status === filter),
    [filter, invitations],
  );

  function clearFeedback() {
    setNotice(null);
    setError(null);
  }

  function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    setFieldErrors({});
    createMutation.mutate(
      { email: email.trim(), role },
      {
        onSuccess: (invitation) => {
          setEmail("");
          setFilter("pending");
          setNotice(`Invitation sent to ${invitation.email}.`);
        },
        onError: (mutationError) => {
          const errors = apiFieldErrors(mutationError);
          setFieldErrors(errors);
          if (!errors.email && !errors.role) {
            setError(
              apiErrorMessage(
                mutationError,
                "The invitation could not be sent. Please try again.",
              ),
            );
          }
        },
      },
    );
  }

  function handleResend(invitation: UserInvitation) {
    clearFeedback();
    resendMutation.mutate(invitation.id, {
      onSuccess: (updated) => setNotice(`A new invitation was sent to ${updated.email}.`),
      onError: (mutationError) =>
        setError(
          apiErrorMessage(
            mutationError,
            "The invitation could not be resent. Please try again.",
          ),
        ),
    });
  }

  function handleRevoke(invitation: UserInvitation) {
    clearFeedback();
    revokeMutation.mutate(invitation.id, {
      onSuccess: (updated) => {
        setConfirmingRevokeId(null);
        setNotice(`Invitation for ${updated.email} was revoked.`);
      },
      onError: (mutationError) =>
        setError(
          apiErrorMessage(
            mutationError,
            "The invitation could not be revoked. Please try again.",
          ),
        ),
    });
  }

  return (
    <div className="space-y-8">
      <section>
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-700">
          Administration
        </p>
        <h1 className="mt-3 font-serif text-4xl font-bold">User invitations</h1>
        <p className="mt-3 max-w-2xl leading-7 text-stone-600">
          Invite team members by email. Their role and email remain fixed while they
          complete their Oikos profile.
        </p>
      </section>

      <section className="grid gap-6 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="h-fit rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-serif text-2xl font-bold">Invite a team member</h2>
          <form className="mt-6 space-y-5" onSubmit={handleInvite}>
            <div>
              <label htmlFor="invite-email" className="text-sm font-semibold text-stone-700">
                Email address
              </label>
              <input
                id="invite-email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-describedby={fieldErrors.email ? "invite-email-error" : undefined}
                className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
                placeholder="team.member@example.org"
              />
              {fieldErrors.email && (
                <p
                  id="invite-email-error"
                  role="alert"
                  className="mt-2 text-sm text-red-700"
                >
                  {fieldErrors.email}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="invite-role" className="text-sm font-semibold text-stone-700">
                Oikos role
              </label>
              <select
                id="invite-role"
                value={role}
                onChange={(event) => setRole(event.target.value as InvitationRole)}
                className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
              >
                {allowedRoles.map((allowedRole) => (
                  <option value={allowedRole} key={allowedRole}>
                    {ROLE_LABELS[allowedRole]}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="w-full rounded-full bg-emerald-700 px-5 py-3 font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
            >
              {createMutation.isPending ? "Sending invitation…" : "Send invitation"}
            </button>
          </form>
        </div>

        <div className="min-w-0 rounded-[2rem] border border-stone-200 bg-white shadow-sm">
          <div className="border-b border-stone-200 p-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-serif text-2xl font-bold">Invitation history</h2>
                <p className="mt-1 text-sm text-stone-500">
                  {invitations.length} invitation{invitations.length === 1 ? "" : "s"} in
                  your scope
                </p>
              </div>
              <label className="text-sm font-semibold text-stone-600">
                Status
                <select
                  aria-label="Invitation status"
                  value={filter}
                  onChange={(event) =>
                    setFilter(event.target.value as "all" | InvitationStatus)
                  }
                  className="ml-3 rounded-xl border border-stone-300 bg-white px-3 py-2 capitalize"
                >
                  {filters.map((value) => (
                    <option value={value} key={value} className="capitalize">
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {(notice || error) && (
              <p
                role={error ? "alert" : "status"}
                className={`mt-5 rounded-2xl px-4 py-3 text-sm ${
                  error ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"
                }`}
              >
                {error ?? notice}
              </p>
            )}
          </div>

          {invitationsQuery.isPending && (
            <p role="status" className="p-8 text-center text-stone-600">
              Loading invitations…
            </p>
          )}
          {invitationsQuery.isError && (
            <div className="p-8 text-center">
              <p role="alert" className="font-semibold text-red-700">
                Invitations could not be loaded.
              </p>
              <button
                type="button"
                onClick={() => void invitationsQuery.refetch()}
                className="mt-4 rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold"
              >
                Try again
              </button>
            </div>
          )}
          {invitationsQuery.isSuccess && visibleInvitations.length === 0 && (
            <div className="p-10 text-center">
              <p className="font-semibold text-stone-800">No {filter} invitations</p>
              <p className="mt-2 text-sm text-stone-500">
                Invitations matching this status will appear here.
              </p>
            </div>
          )}
          {invitationsQuery.isSuccess && visibleInvitations.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[52rem] text-left">
                <thead className="text-xs font-bold uppercase tracking-wider text-stone-500">
                  <tr>
                    <th className="px-5 py-4">Invitee</th>
                    <th className="px-5 py-4">Role</th>
                    <th className="px-5 py-4">Status</th>
                    <th className="px-5 py-4">Timeline</th>
                    <th className="px-5 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleInvitations.map((invitation) => (
                    <InvitationRow
                      key={invitation.id}
                      invitation={invitation}
                      confirmingRevoke={confirmingRevokeId === invitation.id}
                      onCancelRevoke={() => setConfirmingRevokeId(null)}
                      onConfirmRevoke={() => handleRevoke(invitation)}
                      onRequestRevoke={() => setConfirmingRevokeId(invitation.id)}
                      onResend={() => handleResend(invitation)}
                      resendPending={
                        resendMutation.isPending && resendMutation.variables === invitation.id
                      }
                      revokePending={
                        revokeMutation.isPending && revokeMutation.variables === invitation.id
                      }
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
