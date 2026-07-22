import { isAxiosError } from "axios";

type ErrorPayload = Record<string, unknown>;

function payloadFrom(error: unknown): ErrorPayload | null {
  if (!isAxiosError(error) || typeof error.response?.data !== "object") return null;
  return error.response.data as ErrorPayload;
}

function firstMessage(value: unknown) {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    const message = value.find((item) => typeof item === "string");
    return typeof message === "string" ? message : null;
  }
  return null;
}

export function apiErrorMessage(error: unknown, fallback: string) {
  const payload = payloadFrom(error);
  if (!payload) return fallback;

  const detail = firstMessage(payload.detail);
  if (detail) return detail;

  for (const value of Object.values(payload)) {
    const message = firstMessage(value);
    if (message) return message;
  }
  return fallback;
}

export function apiFieldErrors(error: unknown) {
  const payload = payloadFrom(error);
  if (!payload) return {};

  return Object.fromEntries(
    Object.entries(payload).flatMap(([field, value]) => {
      const message = firstMessage(value);
      return message ? [[field, message]] : [];
    }),
  ) as Record<string, string>;
}

export function apiErrorStatus(error: unknown) {
  const status = payloadFrom(error)?.status;
  return typeof status === "string" ? status : null;
}
