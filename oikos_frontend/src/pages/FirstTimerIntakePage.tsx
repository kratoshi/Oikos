import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { apiErrorMessage, apiFieldErrors } from "../api/errors";
import type { CreateFirstTimerInput } from "../api/firstTimers";
import { useCreateFirstTimer } from "../hooks/useFirstTimers";

type IntakeForm = Required<CreateFirstTimerInput>;
type IntakeField = keyof IntakeForm;

const fieldNames: IntakeField[] = [
  "name",
  "phone",
  "email",
  "address",
  "service_date",
  "how_heard",
  "invited_by",
];

function localDateValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function emptyForm(): IntakeForm {
  return {
    name: "",
    phone: "",
    email: "",
    address: "",
    service_date: localDateValue(),
    how_heard: "",
    invited_by: "",
  };
}

const inputClassName =
  "mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3.5 text-base text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100";

export function FirstTimerIntakePage() {
  const createMutation = useCreateFirstTimer();
  const [form, setForm] = useState<IntakeForm>(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<IntakeField, string>>>(
    {},
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [isComplete, setIsComplete] = useState(false);

  function updateField(field: IntakeField, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setFormError(null);
  }

  function validateRequiredFields() {
    const errors: Partial<Record<IntakeField, string>> = {};
    if (!form.name.trim()) errors.name = "Enter the first-timer’s name.";
    if (!form.phone.trim()) errors.phone = "Enter a phone number.";
    return errors;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = validateRequiredFields();
    setFieldErrors(errors);
    setFormError(null);
    if (Object.keys(errors).length > 0) return;

    const submission = Object.fromEntries(
      fieldNames.map((field) => [field, form[field].trim()]),
    ) as unknown as IntakeForm;

    createMutation.mutate(submission, {
      onSuccess: () => {
        setForm(emptyForm());
        setFieldErrors({});
        setFormError(null);
        setIsComplete(true);
      },
      onError: (error) => {
        const serverErrors = apiFieldErrors(error);
        const knownErrors = Object.fromEntries(
          fieldNames.flatMap((field) =>
            serverErrors[field] ? [[field, serverErrors[field]]] : [],
          ),
        ) as Partial<Record<IntakeField, string>>;
        setFieldErrors(knownErrors);
        if (Object.keys(knownErrors).length === 0) {
          setFormError(
            apiErrorMessage(
              error,
              "We couldn’t submit these details. Check your connection and try again.",
            ),
          );
        }
      },
    });
  }

  function registerAnother() {
    createMutation.reset();
    setIsComplete(false);
  }

  if (isComplete) {
    return (
      <main className="grid min-h-screen place-items-center bg-emerald-950 px-5 py-10 sm:px-8">
        <section className="w-full max-w-xl rounded-[2rem] bg-white px-6 py-10 text-center shadow-2xl sm:px-10 sm:py-12">
          <span
            aria-hidden="true"
            className="mx-auto grid size-16 place-items-center rounded-3xl bg-emerald-100 text-2xl font-bold text-emerald-800"
          >
            ✓
          </span>
          <p className="mt-7 text-sm font-bold uppercase tracking-[0.2em] text-emerald-700">
            Details received
          </p>
          <h1 className="mt-3 font-serif text-4xl font-bold text-stone-950">
            First-timer registered
          </h1>
          <p role="status" className="mt-4 leading-7 text-stone-600">
            Thank you. The follow-up team can now continue the welcome process.
          </p>
          <button
            type="button"
            onClick={registerAnother}
            className="mt-8 inline-flex min-h-12 items-center justify-center rounded-full bg-emerald-700 px-7 py-3 font-semibold text-white transition hover:bg-emerald-800 focus:outline-none focus:ring-4 focus:ring-emerald-200"
          >
            Register another first-timer
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-stone-100">
      <header className="bg-emerald-950 px-5 py-5 text-white sm:px-8">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <Link to="/first-timer-intake" className="font-serif text-2xl font-bold">
            Oikos
          </Link>
          <Link
            to="/login"
            className="rounded-full border border-emerald-700 px-4 py-2 text-sm font-semibold text-emerald-50 transition hover:bg-emerald-900"
          >
            Member login
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-5xl gap-7 px-5 py-8 sm:px-8 sm:py-12 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
        <section className="rounded-[2rem] bg-emerald-900 px-6 py-8 text-white sm:px-8">
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-200">
            A warm welcome starts here
          </p>
          <h1 className="mt-4 font-serif text-4xl font-bold leading-tight sm:text-5xl">
            First-timer registration
          </h1>
          <p className="mt-5 leading-7 text-emerald-50">
            Capture their details while the welcome is still fresh, so the follow-up
            team can help them feel known and connected.
          </p>
          <div className="mt-8 rounded-2xl bg-emerald-950/50 p-5 text-sm leading-6 text-emerald-50">
            <p className="font-semibold">Please handle their details with care.</p>
            <p className="mt-2 text-emerald-100">
              This information is collected only for church welcome and follow-up.
            </p>
          </div>
        </section>

        <section className="rounded-[2rem] bg-white px-5 py-8 shadow-xl shadow-stone-300/30 sm:px-8 sm:py-10">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-700">
              Visitor details
            </p>
            <h2 className="mt-3 font-serif text-3xl font-bold text-stone-950">
              Help us stay connected
            </h2>
            <p className="mt-3 text-sm leading-6 text-stone-600">
              Name and phone are required. Everything else can be added when known.
            </p>
          </div>

          <form className="mt-8 space-y-6" onSubmit={handleSubmit} noValidate>
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField
                id="first-timer-name"
                label="Full name"
                required
                error={fieldErrors.name}
              >
                <input
                  id="first-timer-name"
                  name="name"
                  type="text"
                  required
                  aria-required="true"
                  autoComplete="name"
                  value={form.name}
                  onChange={(event) => updateField("name", event.target.value)}
                  aria-invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? "first-timer-name-error" : undefined}
                  className={inputClassName}
                  placeholder="e.g. Ada Okafor"
                />
              </FormField>

              <FormField
                id="first-timer-phone"
                label="Phone number"
                required
                error={fieldErrors.phone}
              >
                <input
                  id="first-timer-phone"
                  name="phone"
                  type="tel"
                  required
                  aria-required="true"
                  inputMode="tel"
                  autoComplete="tel"
                  value={form.phone}
                  onChange={(event) => updateField("phone", event.target.value)}
                  aria-invalid={Boolean(fieldErrors.phone)}
                  aria-describedby={
                    fieldErrors.phone ? "first-timer-phone-error" : undefined
                  }
                  className={inputClassName}
                  placeholder="e.g. 0801 234 5678"
                />
              </FormField>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <FormField
                id="first-timer-email"
                label="Email address"
                error={fieldErrors.email}
              >
                <input
                  id="first-timer-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={form.email}
                  onChange={(event) => updateField("email", event.target.value)}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={
                    fieldErrors.email ? "first-timer-email-error" : undefined
                  }
                  className={inputClassName}
                  placeholder="Optional"
                />
              </FormField>

              <FormField
                id="service-date"
                label="Service date"
                error={fieldErrors.service_date}
              >
                <input
                  id="service-date"
                  name="service_date"
                  type="date"
                  value={form.service_date}
                  onChange={(event) => updateField("service_date", event.target.value)}
                  aria-invalid={Boolean(fieldErrors.service_date)}
                  aria-describedby={
                    fieldErrors.service_date ? "service-date-error" : undefined
                  }
                  className={inputClassName}
                />
              </FormField>
            </div>

            <FormField
              id="first-timer-address"
              label="Address"
              error={fieldErrors.address}
            >
              <textarea
                id="first-timer-address"
                name="address"
                rows={3}
                value={form.address}
                onChange={(event) => updateField("address", event.target.value)}
                aria-invalid={Boolean(fieldErrors.address)}
                aria-describedby={
                  fieldErrors.address ? "first-timer-address-error" : undefined
                }
                className={inputClassName}
                placeholder="Optional"
              />
            </FormField>

            <div className="grid gap-5 sm:grid-cols-2">
              <FormField
                id="how-heard"
                label="How did they hear about us?"
                error={fieldErrors.how_heard}
              >
                <input
                  id="how-heard"
                  name="how_heard"
                  type="text"
                  value={form.how_heard}
                  onChange={(event) => updateField("how_heard", event.target.value)}
                  aria-invalid={Boolean(fieldErrors.how_heard)}
                  aria-describedby={
                    fieldErrors.how_heard ? "how-heard-error" : undefined
                  }
                  className={inputClassName}
                  placeholder="Friend, social media…"
                />
              </FormField>

              <FormField
                id="invited-by"
                label="Invited by"
                error={fieldErrors.invited_by}
              >
                <input
                  id="invited-by"
                  name="invited_by"
                  type="text"
                  value={form.invited_by}
                  onChange={(event) => updateField("invited_by", event.target.value)}
                  aria-invalid={Boolean(fieldErrors.invited_by)}
                  aria-describedby={
                    fieldErrors.invited_by ? "invited-by-error" : undefined
                  }
                  className={inputClassName}
                  placeholder="Optional"
                />
              </FormField>
            </div>

            {formError && (
              <p
                role="alert"
                className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={createMutation.isPending}
              className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-emerald-700 px-6 py-3.5 font-semibold text-white transition hover:bg-emerald-800 focus:outline-none focus:ring-4 focus:ring-emerald-200 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {createMutation.isPending ? "Submitting details…" : "Register first-timer"}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}

interface FormFieldProps {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  children: ReactNode;
}

function FormField({ id, label, required = false, error, children }: FormFieldProps) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold text-stone-700">
        {label}
        {required ? (
          <span className="ml-1 text-red-700" aria-hidden="true">
            *
          </span>
        ) : (
          <span className="ml-2 font-normal text-stone-500">Optional</span>
        )}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
