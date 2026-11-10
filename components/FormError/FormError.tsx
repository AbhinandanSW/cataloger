import { ApiRequestError } from "@/utils/apiClient";
import styles from "./FormError.module.css";

/** Shows an API or validation error above a form. Renders nothing without an error. */
export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  const message =
    error instanceof ApiRequestError || error instanceof Error ? error.message : "Something went wrong. Try again.";
  return (
    <p role="alert" className={styles.error}>
      {message}
    </p>
  );
}

/** Field-level messages from a 400 response ({ field: [messages] }). */
export function fieldErrors(error: unknown): Record<string, string | undefined> {
  if (error instanceof ApiRequestError && error.details && typeof error.details === "object") {
    return Object.fromEntries(
      Object.entries(error.details as Record<string, string[] | undefined>).map(([k, v]) => [k, v?.[0]]),
    );
  }
  return {};
}
