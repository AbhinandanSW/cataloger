import { db, schema } from "@/server/db/client";
import {
    type ArchiveResponse,
} from "@/types/api";
import { and, desc, eq, sql } from "drizzle-orm";
import { CACHE_PUBLISHED } from "@/server/http/cache_headers";
import { json, not_found } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/**
 * GET /v/:ws/publications — A workspace's live publications (public archive page), newest first.
 * Cover and page count come from the published snapshot (what readers see), read in SQL so the
 * page list itself is never loaded.
 */
export async function list_archive({ params }: HandlerContext): Promise<Response> {
  const [workspace] = await db
    .select({ id: schema.workspaces.id, name: schema.workspaces.name, slug: schema.workspaces.slug })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.slug, params.ws));
  if (!workspace) throw not_found("Workspace");
  const snap = schema.publication_snapshots;
  const rows = await db
    .select({
      name: schema.publications.name,
      slug: schema.publications.slug,
      publishedAt: schema.publications.publishedAt,
      locked: sql<number>`${schema.publications.passwordHash} is not null`,
      cover: sql<string | null>`${snap.data}#>>'{pages,0,images,md}'`,
      pageCount: sql<number>`jsonb_array_length(${snap.data}->'pages')`,
    })
    .from(schema.publications)
    .innerJoin(snap, eq(snap.id, schema.publications.publishedSnapshotId))
    .where(and(eq(schema.publications.workspaceId, workspace.id), eq(schema.publications.status, "live")))
    .orderBy(desc(schema.publications.publishedAt))
    .limit(200);
  const body: ArchiveResponse = {
    workspace: { name: workspace.name, slug: workspace.slug },
    items: rows.map((r) => ({
      name: r.name,
      slug: r.slug,
      coverUrl: r.cover,
      pageCount: Number(r.pageCount),
      publishedAt: r.publishedAt?.toISOString() ?? null,
      locked: !!r.locked,
    })),
  };
  return json(body, { headers: { "Cache-Control": CACHE_PUBLISHED } });
}
