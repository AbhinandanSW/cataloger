import { db, query, schema } from "@/server/db/client";
import {
    type ViewerManifest,
    type ViewerPage,
    type ViewerPageMeta,
} from "@/types/api";
import { is_public_status } from "@/types/enums";
import type { Publication } from "@/types/models";
import type { TocEntry } from "@/types/overlay";
import { and, eq, sql } from "drizzle-orm";
import { get_workspace_role } from "@/server/auth/session";
import { is_unlocked, password_required } from "@/server/auth/viewer_access";
import { not_found } from "@/server/http/responses";
import { has_feature } from "./plan";

export const is_public = (p: Publication) => is_public_status(p.status) && !!p.publishedSnapshotId;

export async function find_publication(ws_slug: string, slug: string) {
  const [row] = await db
    .select({ pub: schema.publications, workspace: schema.workspaces })
    .from(schema.publications)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.publications.workspaceId))
    .where(and(eq(schema.workspaces.slug, ws_slug), eq(schema.publications.slug, slug)));
  return row;
}

export type Source = { kind: "draft" } | { kind: "snapshot"; snapshotId: string; version: number };

/**
 * Which pages a request may see: the published snapshot, or (team members only) the draft.
 * Draft and archived publications are 404 for everyone else; password-protected ones
 * need the unlock cookie.
 */
export async function viewer_source(req: Request, params: Record<string, string>, preview: boolean, user_id: string | undefined) {
  const row = await find_publication(params.ws, params.slug);
  if (!row) throw not_found("Publication");
  const { pub, workspace } = row;
  const member = (await get_workspace_role(user_id, workspace.id)) !== null;
  // Team members never need the password; readers need an unlock cookie.
  if (!member && is_public(pub) && !is_unlocked(req, pub)) throw password_required(pub, workspace.name);

  let source: Source;
  if (preview && member) source = { kind: "draft" };
  else if (pub.publishedSnapshotId && (is_public(pub) || member)) {
    const [snap] = await db
      .select({ id: schema.publication_snapshots.id, version: schema.publication_snapshots.version })
      .from(schema.publication_snapshots)
      .where(eq(schema.publication_snapshots.id, pub.publishedSnapshotId));
    if (!snap) throw not_found("Publication");
    source = { kind: "snapshot", snapshotId: snap.id, version: snap.version };
  } else if (member) source = { kind: "draft" }; // members can look at a never-published draft
  else throw not_found("Publication");
  return { pub, workspace, member, source };
}

// Snapshots hold every page in one JSON document; Postgres reads just the parts we need
// (jsonb), so a 1,000-page catalog is never parsed in JavaScript per request.
export const snapshot_meta = (snapshot_id: string) =>
  query<ViewerPageMeta>(
    db,
    sql`SELECT (p.ord - 1)::int + 1 AS "pageNumber", (p.page->>'width')::int AS width,
               (p.page->>'height')::int AS height, p.page#>>'{images,thumb}' AS thumb
          FROM publication_snapshots s, jsonb_array_elements(s.data->'pages') WITH ORDINALITY AS p(page, ord)
         WHERE s.id = ${snapshot_id}
         ORDER BY p.ord`,
  );

export const snapshot_toc = async (snapshot_id: string) =>
  (await query<{ toc: TocEntry[] | null }>(db, sql`SELECT data->'toc' AS toc FROM publication_snapshots WHERE id = ${snapshot_id}`))[0]?.toc ?? [];

export const snapshot_chunk = async (snapshot_id: string, from: number, count: number) =>
  (
    await query<{ page: ViewerPage }>(
      db,
      sql`SELECT p.page FROM publication_snapshots s, jsonb_array_elements(s.data->'pages') WITH ORDINALITY AS p(page, ord)
           WHERE s.id = ${snapshot_id} AND p.ord >= ${from} AND p.ord < ${from + count}
           ORDER BY p.ord`,
    )
  ).map((r) => (typeof r.page === "string" ? (JSON.parse(r.page) as ViewerPage) : r.page));

/** Viewer settings without the parts the workspace's plan no longer includes. */
export function reader_settings(workspace: Parameters<typeof has_feature>[0], settings: ViewerManifest["settings"]): ViewerManifest["settings"] {
  const out = { ...settings };
  if (!has_feature(workspace, "customCode")) delete out.codeInjection;
  if (!has_feature(workspace, "googleAnalytics")) delete out.googleAnalyticsId;
  return out;
}
