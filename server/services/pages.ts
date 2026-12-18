import { schema } from "@/server/db/client";
import { type JobResponse } from "@/types/api";
import { z } from "zod";

export const page_params = z.object({ n: z.coerce.number().int().min(1) });

export function to_job(row: typeof schema.jobs.$inferSelect): JobResponse {
  // A failed attempt that will be retried still counts as running for the caller.
  return { id: row.id, type: row.type, status: row.status, error: row.status === "failed" ? row.lastError : null, result: row.result ?? null };
}
