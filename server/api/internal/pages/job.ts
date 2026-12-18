import { db, schema } from "@/server/db/client";
import { to_job } from "@/server/services/pages";
import { and, eq, sql } from "drizzle-orm";
import { json, not_found } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_publication } from "@/server/services/publications";

/** GET /publications/:id/jobs/:jobId — Status and result of a job started for this publication. */
export async function get_job({ user, params }: AuthedContext): Promise<Response> {
  const { pub } = await require_publication(user.id, params.id, "viewer");
  const [row] = await db
    .select()
    .from(schema.jobs)
    .where(and(eq(schema.jobs.id, params.jobId), sql`${schema.jobs.payload}->>'publicationId' = ${pub.id}`));
  if (!row) throw not_found("Job");
  return json(to_job(row));
}
