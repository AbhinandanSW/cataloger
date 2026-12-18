import { db, schema } from "@/server/db/client";
import {
    type VersionSummary,
} from "@/types/api";
import { desc, eq } from "drizzle-orm";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_publication } from "@/server/services/publications";

/** GET /publications/:id/versions — Published snapshot history. */
export async function list_publication_versions({ user, params }: AuthedContext): Promise<Response> {
  const { pub } = await require_publication(user.id, params.id, "viewer");
  const rows = await db
    .select({
      version: schema.publication_snapshots.version,
      createdAt: schema.publication_snapshots.createdAt,
      name: schema.users.name,
    })
    .from(schema.publication_snapshots)
    .innerJoin(schema.users, eq(schema.users.id, schema.publication_snapshots.publishedBy))
    .where(eq(schema.publication_snapshots.publicationId, pub.id))
    .orderBy(desc(schema.publication_snapshots.version));
  const body: VersionSummary[] = rows.map((r) => ({
    version: r.version,
    publishedAt: r.createdAt.toISOString(),
    publishedBy: r.name,
  }));
  return json(body);
}
