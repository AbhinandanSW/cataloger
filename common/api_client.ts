import type { ApiError } from "@/types/api";

/** Our own API, used by the app's pages (server/api/internal). */
export const INTERNAL_API_BASE = "/api/internal";

/** The API clients call from their platforms with an API key (server/api/external). */
export const EXTERNAL_API_BASE = "/api/v1";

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
export async function api_fetch<T>(path: string, { body, headers, ...init }: Options = {}): Promise<T> {
  const res = await fetch(`${INTERNAL_API_BASE}${path}`, {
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

/** Downloads a file from the API (e.g. an Excel report) and saves it under the server's file name. */
export async function api_download(path: string, fallback_name: string): Promise<void> {
  const res = await fetch(`${INTERNAL_API_BASE}${path}`, { credentials: "same-origin" });
  if (!res.ok) {
    const err = ((await res.json().catch(() => null)) as ApiError | null)?.error;
    throw new ApiRequestError(res.status, err?.code ?? "unknown_error", err?.message ?? res.statusText, err?.details);
  }
  const name = res.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ?? fallback_name;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
