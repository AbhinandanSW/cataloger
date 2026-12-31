import { db, schema } from "@/server/db/client";
import { file_url } from "@/server/services/storage";
import { type AssetItem, type ViewerAsset } from "@/types/api";
import type { AssetKind } from "@/types/enums";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { require_workspace_role_by_id } from "@/server/auth/session";
import { not_found } from "@/server/http/responses";

/**
 * Media library: images and videos a workspace uses in hotspots.
 * Files live under assets/<workspaceId>/<assetId>/:
 *   original.<ext>   what was uploaded
 *   display.webp     images: at most 2000 px, what readers see
 *   thumb.webp       images: 400 px, for pickers and lists
 */

export const a = schema.assets;

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export const ASSET_TYPES = [...IMAGE_TYPES, "video/mp4"] as const;

export const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "video/mp4": "mp4" };

export const folder = (row: { workspaceId: string; id: string }) => `assets/${row.workspaceId}/${row.id}`;

/** Public URLs for an asset row. */
export function asset_urls(row: { workspaceId: string; id: string; kind: AssetKind; fileKey: string }) {
  if (row.kind === "video") return { url: file_url(row.fileKey), thumbUrl: null };
  return { url: file_url(`${folder(row)}/display.webp`), thumbUrl: file_url(`${folder(row)}/thumb.webp`) };
}

export const to_item = (row: typeof a.$inferSelect): AssetItem => ({
  id: row.id,
  kind: row.kind,
  fileName: row.fileName,
  ...asset_urls(row),
  width: row.width,
  height: row.height,
  size: row.size,
  createdAt: row.createdAt.toISOString(),
});

export async function require_asset(user_id: string, id: string, min_role: "viewer" | "editor") {
  const [row] = await db.select().from(a).where(eq(a.id, id));
  if (!row) throw not_found("Asset");
  await require_workspace_role_by_id(user_id, row.workspaceId, min_role, "Asset");
  return row;
}

/** Publications of the asset's workspace whose draft or published versions use it (ids are UUIDs, so a text match is exact). */
export async function usage(asset: { id: string; workspaceId: string }) {
  const needle = `"${asset.id}"`;
  const uses = (column: SQLiteColumn) => and(eq(schema.publications.workspaceId, asset.workspaceId), sql`instr(${column}, ${needle}) > 0`);
  const [drafts, snapshots] = await Promise.all([
    db
      .selectDistinct({ id: schema.publications.id, name: schema.publications.name })
      .from(schema.publication_pages)
      .innerJoin(schema.publications, eq(schema.publications.id, schema.publication_pages.publicationId))
      .where(uses(schema.publication_pages.overlays)),
    db
      .selectDistinct({ id: schema.publications.id, name: schema.publications.name })
      .from(schema.publication_snapshots)
      .innerJoin(schema.publications, eq(schema.publications.id, schema.publication_snapshots.publicationId))
      .where(uses(schema.publication_snapshots.data)),
  ]);
  const by_id = new Map([...drafts, ...snapshots].map((p) => [p.id, p.name]));
  return [...by_id.values()];
}

/** Asset ids referenced by hotspots (image, slideshow, uploaded video). */
export function asset_ids_in(pages: { overlays: { items: { action: Record<string, unknown> & { type: string } }[] } }[]) {
  const ids = new Set<string>();
  for (const p of pages) {
    for (const h of p.overlays.items) {
      const act = h.action;
      if (act.type === "image" && typeof act.assetId === "string" && act.assetId) ids.add(act.assetId);
      if (act.type === "slideshow" && Array.isArray(act.assetIds)) for (const id of act.assetIds) if (typeof id === "string") ids.add(id);
      if (act.type === "video" && act.source === "upload" && typeof act.assetId === "string" && act.assetId) ids.add(act.assetId);
    }
  }
  return [...ids];
}

/** id -> what the viewer needs, for assets of this workspace only. */
export async function viewer_assets(workspace_id: string, ids: string[]): Promise<Record<string, ViewerAsset>> {
  if (ids.length === 0) return {};
  const rows = await db
    .select()
    .from(a)
    .where(and(eq(a.workspaceId, workspace_id), inArray(a.id, ids)));
  return Object.fromEntries(rows.map((r) => [r.id, { kind: r.kind, ...asset_urls(r), width: r.width, height: r.height }]));
}
