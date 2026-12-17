import { db, query, schema } from "@/server/db/client";
import {
    type ViewerManifest,
    type ViewerPage,
    type ViewerPageMeta,
} from "@/types/api";
import { isPublicStatus } from "@/types/enums";
import type { Publication } from "@/types/models";
import type { TocEntry } from "@/types/overlay";
import { and, eq, sql } from "drizzle-orm";
import { getWorkspaceRole } from "@/server/auth/session";
import { isUnlocked, passwordRequired } from "@/server/auth/viewer_access";
import { notFound } from "@/server/http/responses";
import { hasFeature } from "./plan";

export const isPublic = (p: Publication) => isPublicStatus(p.status) && !!p.publishedSnapshotId;

export async function findPublication(wsSlug: string, slug: string) {
  const [row] = await db
    .select({ pub: schema.publications, workspace: schema.workspaces })
    .from(schema.publications)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.publications.workspaceId))
    .where(and(eq(schema.workspaces.slug, wsSlug), eq(schema.publications.slug, slug)));
  return row;
}

export type Source = { kind: "draft" } | { kind: "snapshot"; snapshotId: string; version: number };

/**
 * Which pages a request may see: the published snapshot, or (team members only) the draft.
 * Draft and archived publications are 404 for everyone else; password-protected ones
 * need the unlock cookie.
 */
export async function viewerSource(req: Request, params: Record<string, string>, preview: boolean, userId: string | undefined) {
  const row = await findPublication(params.ws, params.slug);
  if (!row) throw notFound("Publication");
  const { pub, workspace } = row;
  const member = (await getWorkspaceRole(userId, workspace.id)) !== null;
  // Team members never need the password; readers need an unlock cookie.
  if (!member && isPublic(pub) && !isUnlocked(req, pub)) throw passwordRequired(pub, workspace.name);

  let source: Source;
  if (preview && member) source = { kind: "draft" };
  else if (pub.publishedSnapshotId && (isPublic(pub) || member)) {
    const [snap] = await db
      .select({ id: schema.publicationSnapshots.id, version: schema.publicationSnapshots.version })
      .from(schema.publicationSnapshots)
      .where(eq(schema.publicationSnapshots.id, pub.publishedSnapshotId));
    if (!snap) throw notFound("Publication");
    source = { kind: "snapshot", snapshotId: snap.id, version: snap.version };
  } else if (member) source = { kind: "draft" }; // members can look at a never-published draft
  else throw notFound("Publication");
  return { pub, workspace, member, source };
}

// Snapshots hold every page in one JSON document; Postgres reads just the parts we need
// (jsonb), so a 1,000-page catalog is never parsed in JavaScript per request.
export const snapshotMeta = (snapshotId: string) =>
  query<ViewerPageMeta>(
    db,
    sql`SELECT (p.ord - 1)::int + 1 AS "pageNumber", (p.page->>'width')::int AS width,
               (p.page->>'height')::int AS height, p.page#>>'{images,thumb}' AS thumb
          FROM publication_snapshots s, jsonb_array_elements(s.data->'pages') WITH ORDINALITY AS p(page, ord)
         WHERE s.id = ${snapshotId}
         ORDER BY p.ord`,
  );

export const snapshotToc = async (snapshotId: string) =>
  (await query<{ toc: TocEntry[] | null }>(db, sql`SELECT data->'toc' AS toc FROM publication_snapshots WHERE id = ${snapshotId}`))[0]?.toc ?? [];

export const snapshotChunk = async (snapshotId: string, from: number, count: number) =>
  (
    await query<{ page: ViewerPage }>(
      db,
      sql`SELECT p.page FROM publication_snapshots s, jsonb_array_elements(s.data->'pages') WITH ORDINALITY AS p(page, ord)
           WHERE s.id = ${snapshotId} AND p.ord >= ${from} AND p.ord < ${from + count}
           ORDER BY p.ord`,
    )
  ).map((r) => (typeof r.page === "string" ? (JSON.parse(r.page) as ViewerPage) : r.page));

/** Viewer settings without the parts the workspace's plan no longer includes. */
export function readerSettings(workspace: Parameters<typeof hasFeature>[0], settings: ViewerManifest["settings"]): ViewerManifest["settings"] {
  const out = { ...settings };
  if (!hasFeature(workspace, "customCode")) delete out.codeInjection;
  if (!hasFeature(workspace, "googleAnalytics")) delete out.googleAnalyticsId;
  return out;
}
