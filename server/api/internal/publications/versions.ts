import { db, schema } from "@/server/db/client";
import {
    type VersionSummary,
} from "@/types/api";
import { desc, eq } from "drizzle-orm";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requirePublication } from "@/server/services/publications";

/** GET /publications/:id/versions — Published snapshot history. */
export async function list_publication_versions({ user, params }: AuthedContext): Promise<Response> {
  const { pub } = await requirePublication(user.id, params.id, "viewer");
  const rows = await db
    .select({
      version: schema.publicationSnapshots.version,
      createdAt: schema.publicationSnapshots.createdAt,
      name: schema.users.name,
    })
    .from(schema.publicationSnapshots)
    .innerJoin(schema.users, eq(schema.users.id, schema.publicationSnapshots.publishedBy))
    .where(eq(schema.publicationSnapshots.publicationId, pub.id))
    .orderBy(desc(schema.publicationSnapshots.version));
  const body: VersionSummary[] = rows.map((r) => ({
    version: r.version,
    publishedAt: r.createdAt.toISOString(),
    publishedBy: r.name,
  }));
  return json(body);
}
