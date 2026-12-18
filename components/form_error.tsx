import { ApiRequestError } from "@/common/api_client";
import { Alert } from "@/ui";

/** An API or validation error shown above a form. Renders nothing without an error. */
export function FormError({ error }: { error: unknown }) {
  if (!error) return null;

  const message = error instanceof Error ? error.message : "Something went wrong. Try again.";
  return <Alert tone="bad">{message}</Alert>;
}

/** Messages per field from a 400 response ({ field: [messages] }): the first one of each. */
export function field_errors(error: unknown): Record<string, string | undefined> {
  if (!(error instanceof ApiRequestError) || !error.details || typeof error.details !== "object") return {};

  const details = error.details as Record<string, string[] | undefined>;
  return Object.fromEntries(Object.entries(details).map(([field, messages]) => [field, messages?.[0]]));
}
