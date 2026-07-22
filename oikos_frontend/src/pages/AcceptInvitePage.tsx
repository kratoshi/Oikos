import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { apiErrorMessage, apiErrorStatus, apiFieldErrors } from "../api/errors";
import type { AcceptInvitationInput, InvalidInvitationStatus } from "../api/invitations";
import { ROLE_LABELS } from "../auth/roleAccess";
import { useAcceptInvitation, useInvitationValidation } from "../hooks/useInvitations";

const invalidStates: Record<
  InvalidInvitationStatus,
  { title: string; description: string }
> = {
  invalid: {
    title: "This invitation link is invalid",
    description: "Check that you opened the complete link from your invitation email.",
  },
  expired: {
    title: "This invitation has expired",
    description: "Ask your Oikos administrator or coordinator to resend the invitation.",
  },
  revoked: {
    title: "This invitation was revoked",
    description: "Contact the person who invited you if you still need an Oikos account.",
  },
  accepted: {
    title: "This invitation has already been used",
    description: "Your account may already be active. Continue to login with your username.",
  },
};

function InviteState({ status }: { status: InvalidInvitationStatus }) {
  const content = invalidStates[status];
  return (
    <div className="text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-amber-100 text-xl font-bold text-amber-900">
        !
      </span>
      <h1 className="mt-6 font-serif text-3xl font-bold">{content.title}</h1>
      <p className="mt-4 leading-7 text-stone-600">{content.description}</p>
      {status === "accepted" && (
        <Link
          to="/login"
          className="mt-7 inline-flex rounded-full bg-emerald-700 px-6 py-3 font-semibold text-white"
        >
          Continue to login
        </Link>
      )}
    </div>
  );
}

export function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const validation = useInvitationValidation(token);
  const acceptMutation = useAcceptInvitation();
  const [form, setForm] = useState<Omit<AcceptInvitationInput, "token">>({
    first_name: "",
    last_name: "",
    username: "",
    password: "",
    password_confirm: "",
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [acceptedUsername, setAcceptedUsername] = useState<string | null>(null);
  const [submissionState, setSubmissionState] =
    useState<InvalidInvitationStatus | null>(null);

  function updateField(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: "" }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);

    if (form.password !== form.password_confirm) {
      setFieldErrors({ password_confirm: "The passwords do not match." });
      return;
    }

    const submission = {
      token,
      ...form,
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      username: form.username.trim(),
    };
    acceptMutation.mutate(
      submission,
      {
        onSuccess: () => setAcceptedUsername(submission.username),
        onError: (error) => {
          const status = apiErrorStatus(error);
          if (status && status in invalidStates) {
            setSubmissionState(status as InvalidInvitationStatus);
            return;
          }
          const errors = apiFieldErrors(error);
          setFieldErrors(errors);
          const formFields = [
            "first_name",
            "last_name",
            "username",
            "password",
            "password_confirm",
          ];
          if (!formFields.some((field) => errors[field])) {
            setFormError(
              apiErrorMessage(
                error,
                "Your profile could not be completed. Please try again.",
              ),
            );
          }
        },
      },
    );
  }

  let content;
  if (!token) {
    content = <InviteState status="invalid" />;
  } else if (validation.isPending) {
    content = (
      <div className="py-12 text-center" role="status">
        <span className="mx-auto block size-10 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-700" />
        <p className="mt-5 font-semibold text-stone-600">Checking your invitation…</p>
      </div>
    );
  } else if (validation.isError) {
    content = (
      <div className="py-8 text-center">
        <h1 className="font-serif text-3xl font-bold">We couldn’t check this invitation</h1>
        <p role="alert" className="mt-4 text-stone-600">
          Oikos could not be reached. Please check your connection and try again.
        </p>
        <button
          type="button"
          onClick={() => void validation.refetch()}
          className="mt-7 rounded-full bg-emerald-700 px-6 py-3 font-semibold text-white"
        >
          Try again
        </button>
      </div>
    );
  } else if (validation.data && !validation.data.valid) {
    content = <InviteState status={validation.data.status} />;
  } else if (submissionState) {
    content = <InviteState status={submissionState} />;
  } else if (acceptedUsername) {
    content = (
      <div className="text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-3xl bg-emerald-100 text-2xl font-bold text-emerald-800">
          ✓
        </span>
        <p className="mt-7 text-sm font-bold uppercase tracking-[0.2em] text-emerald-700">
          Account ready
        </p>
        <h1 className="mt-3 font-serif text-4xl font-bold">Welcome to Oikos</h1>
        <p className="mt-4 leading-7 text-stone-600">
          Your profile is complete. Sign in with the username and password you just
          created.
        </p>
        <Link
          to="/login"
          state={{ username: acceptedUsername }}
          className="mt-8 inline-flex rounded-full bg-emerald-700 px-7 py-3 font-semibold text-white transition hover:bg-emerald-800"
        >
          Sign in to Oikos
        </Link>
      </div>
    );
  } else if (validation.data?.valid) {
    const invitation = validation.data;
    content = (
      <div>
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-700">
          Account invitation
        </p>
        <h1 className="mt-3 font-serif text-4xl font-bold">Complete your Oikos profile</h1>
        <p className="mt-4 leading-7 text-stone-600">
          Your email and role were chosen by the person who invited you. Add your name,
          username, and password to activate your account.
        </p>

        <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="invited-email" className="text-sm font-semibold text-stone-700">
                Email
              </label>
              <input
                id="invited-email"
                value={invitation.email}
                readOnly
                className="mt-2 w-full rounded-2xl border border-stone-200 bg-stone-100 px-4 py-3 text-stone-600"
              />
            </div>
            <div>
              <label htmlFor="invited-role" className="text-sm font-semibold text-stone-700">
                Oikos role
              </label>
              <input
                id="invited-role"
                value={ROLE_LABELS[invitation.role]}
                readOnly
                className="mt-2 w-full rounded-2xl border border-stone-200 bg-stone-100 px-4 py-3 text-stone-600"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {(["first_name", "last_name"] as const).map((field) => (
              <div key={field}>
                <label htmlFor={field} className="text-sm font-semibold text-stone-700">
                  {field === "first_name" ? "First name" : "Last name"}
                </label>
                <input
                  id={field}
                  required
                  autoComplete={field === "first_name" ? "given-name" : "family-name"}
                  value={form[field]}
                  onChange={(event) => updateField(field, event.target.value)}
                  className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
                />
                {fieldErrors[field] && (
                  <p className="mt-2 text-sm text-red-700">{fieldErrors[field]}</p>
                )}
              </div>
            ))}
          </div>

          <div>
            <label htmlFor="invite-username" className="text-sm font-semibold text-stone-700">
              Username
            </label>
            <input
              id="invite-username"
              required
              autoComplete="username"
              value={form.username}
              onChange={(event) => updateField("username", event.target.value)}
              className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
            />
            {fieldErrors.username && (
              <p className="mt-2 text-sm text-red-700">{fieldErrors.username}</p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {(["password", "password_confirm"] as const).map((field) => (
              <div key={field}>
                <label htmlFor={field} className="text-sm font-semibold text-stone-700">
                  {field === "password" ? "Password" : "Confirm password"}
                </label>
                <input
                  id={field}
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={form[field]}
                  onChange={(event) => updateField(field, event.target.value)}
                  className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
                />
                {fieldErrors[field] && (
                  <p className="mt-2 text-sm text-red-700">{fieldErrors[field]}</p>
                )}
              </div>
            ))}
          </div>
          <p className="text-sm leading-6 text-stone-500">
            Use at least 8 characters and avoid common or entirely numeric passwords.
          </p>
          {formError && (
            <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800">
              {formError}
            </p>
          )}
          <button
            type="submit"
            disabled={acceptMutation.isPending}
            className="w-full rounded-full bg-emerald-700 px-5 py-3 font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
          >
            {acceptMutation.isPending ? "Creating your account…" : "Complete profile"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <main className="grid min-h-screen place-items-center bg-emerald-950 px-5 py-10">
      <section className="w-full max-w-2xl rounded-[2rem] bg-white p-7 shadow-2xl md:p-10">
        <Link to="/login" className="font-serif text-2xl font-bold text-emerald-800">
          Oikos
        </Link>
        <div className="mt-9">{content}</div>
      </section>
    </main>
  );
}
