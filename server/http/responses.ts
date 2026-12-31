import { sql } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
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

export const bad_request = (message: string, details?: unknown) =>
  new HttpError(400, "bad_request", message, details);
export const unauthorized = (message = "Sign in required") => new HttpError(401, "unauthorized", message);
export const forbidden = (message = "You do not have access to this") => new HttpError(403, "forbidden", message);
export const not_found = (what = "Resource") => new HttpError(404, "not_found", `${what} not found`);
export const conflict = (message: string, details?: unknown) => new HttpError(409, "conflict", message, details);

export const json = (data: unknown, init: ResponseInit = {}) => Response.json(data, init);
export const created = (data: unknown) => Response.json(data, { status: 201 });
export const no_content = () => new Response(null, { status: 204 });

export function error_response(status: number, code: string, message: string, details?: unknown) {
  const body: ApiError = { error: { code, message, ...(details !== undefined ? { details } : {}) } };
  return Response.json(body, { status });
}

/** Largest JSON body accepted. A page can hold hundreds of hotspots; nothing needs more than this. */
const MAX_JSON_BYTES = 2 * 1024 * 1024;

/** The body as text, read only up to MAX_JSON_BYTES whatever Content-Length says. */
async function read_text(req: Request): Promise<string> {
  const too_big = () => new HttpError(413, "body_too_large", "This request is too large");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_JSON_BYTES) throw too_big();
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks).toString("utf8");
    size += value.byteLength;
    if (size > MAX_JSON_BYTES) {
      await reader.cancel();
      throw too_big();
    }
    chunks.push(value);
  }
}

/** Parses and validates a JSON body; throws 400 with field errors if invalid. */
export async function parse_body<S extends ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = JSON.parse(await read_text(req));
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw bad_request("Request body must be valid JSON");
  }
  try {
    return schema.parse(raw);
  } catch (err) {
    if (err instanceof ZodError) throw bad_request("Invalid request body", z.flattenError(err).fieldErrors);
    throw err;
  }
}

/** Validates path or query params (strings) with a schema; throws 400 if invalid. */
export function parse_params<S extends ZodType>(params: unknown, schema: S): z.infer<S> {
  const r = schema.safeParse(params);
  if (!r.success) throw bad_request("Invalid parameters", z.flattenError(r.error).fieldErrors);
  return r.data;
}

/** The column contains `term`, ignoring case in any alphabet (fold is defined in server/db/client.ts). */
export const contains_text = (column: SQLiteColumn, term: string) => sql`instr(fold(${column}), ${term.toLowerCase()}) > 0`;

/** Converts anything thrown inside a handler into a response. */
export function to_error_response(err: unknown): Response {
  if (err instanceof HttpError) return error_response(err.status, err.code, err.message, err.details);
  if (err instanceof ZodError) return error_response(400, "bad_request", "Invalid input", z.flattenError(err));
  console.error("[api] unhandled error", err);
  return error_response(500, "internal_error", "Something went wrong");
}
