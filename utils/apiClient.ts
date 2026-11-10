import type { ApiError } from "@/types/api";

/** Base path of the backend router (see app/api/v1/[...path]/route.ts). */
export const API_BASE = "/api/v1";

export class ApiRequestError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

type Options = Omit<RequestInit, "body"> & { body?: unknown };

/** Fetch wrapper used by hooks: JSON in/out, cookies included, typed errors. */
export async function apiFetch<T>(path: string, { body, headers, ...init }: Options = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "same-origin",
    ...init,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const err = (data as ApiError | null)?.error;
    throw new ApiRequestError(
      res.status,
      err?.code ?? "unknown_error",
      err?.message ?? res.statusText,
      err?.details,
    );
  }
  return data as T;
}
