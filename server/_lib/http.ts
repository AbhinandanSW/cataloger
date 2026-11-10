import { sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { z, ZodError, type ZodType } from "zod";
import type { ApiError } from "@/types/api";

/** Error a handler can throw; the router turns it into a JSON error response. */
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new HttpError(400, "bad_request", message, details);
export const unauthorized = (message = "Sign in required") => new HttpError(401, "unauthorized", message);
export const forbidden = (message = "You do not have access to this") => new HttpError(403, "forbidden", message);
export const notFound = (what = "Resource") => new HttpError(404, "not_found", `${what} not found`);
export const conflict = (message: string, details?: unknown) => new HttpError(409, "conflict", message, details);

export const json = (data: unknown, init: ResponseInit = {}) => Response.json(data, init);
export const created = (data: unknown) => Response.json(data, { status: 201 });
export const noContent = () => new Response(null, { status: 204 });

export function errorResponse(status: number, code: string, message: string, details?: unknown) {
  const body: ApiError = { error: { code, message, ...(details !== undefined ? { details } : {}) } };
  return Response.json(body, { status });
}

/** Placeholder used by handlers that are not built yet. */
export const notImplemented = (name: string) =>
  errorResponse(501, "not_implemented", `${name} is not implemented yet`);

/** Parses and validates a JSON body; throws 400 with field errors if invalid. */
export async function parseBody<S extends ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw badRequest("Request body must be valid JSON");
  }
  try {
    return schema.parse(raw);
  } catch (err) {
    if (err instanceof ZodError) throw badRequest("Invalid request body", z.flattenError(err).fieldErrors);
    throw err;
  }
}

/** Validates path or query params (strings) with a schema; throws 400 if invalid. */
export function parseParams<S extends ZodType>(params: unknown, schema: S): z.infer<S> {
  const r = schema.safeParse(params);
  if (!r.success) throw badRequest("Invalid parameters", z.flattenError(r.error).fieldErrors);
  return r.data;
}

/** `column LIKE %term%` (case-insensitive in SQLite) with the user's own % and _ taken literally. */
/** Case-insensitive "contains" with %, _ and \ in the term matched literally. */
export const containsText = (column: PgColumn, term: string) =>
  sql`${column} ILIKE ${`%${term.replace(/[%_\\]/g, "\\$&")}%`} ESCAPE '\\'`;

/** Converts anything thrown inside a handler into a response. */
export function toErrorResponse(err: unknown): Response {
  if (err instanceof HttpError) return errorResponse(err.status, err.code, err.message, err.details);
  if (err instanceof ZodError) return errorResponse(400, "bad_request", "Invalid input", z.flattenError(err));
  console.error("[api] unhandled error", err);
  return errorResponse(500, "internal_error", "Something went wrong");
}
