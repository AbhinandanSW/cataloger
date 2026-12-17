import { db, schema } from "@/server/db/client";
import { fileUrl } from "@/server/services/storage";
import { type AssetItem, type ViewerAsset } from "@/types/api";
import type { AssetKind } from "@/types/enums";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { requireWorkspaceRoleById } from "@/server/auth/session";
import { notFound } from "@/server/http/responses";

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
export function assetUrls(row: { workspaceId: string; id: string; kind: AssetKind; fileKey: string }) {
  if (row.kind === "video") return { url: fileUrl(row.fileKey), thumbUrl: null };
  return { url: fileUrl(`${folder(row)}/display.webp`), thumbUrl: fileUrl(`${folder(row)}/thumb.webp`) };
}

export const toItem = (row: typeof a.$inferSelect): AssetItem => ({
  id: row.id,
  kind: row.kind,
  fileName: row.fileName,
  ...assetUrls(row),
  width: row.width,
  height: row.height,
  size: row.size,
  createdAt: row.createdAt.toISOString(),
});

export async function requireAsset(userId: string, id: string, minRole: "viewer" | "editor") {
  const [row] = await db.select().from(a).where(eq(a.id, id));
  if (!row) throw notFound("Asset");
  await requireWorkspaceRoleById(userId, row.workspaceId, minRole, "Asset");
  return row;
}

/** Publications whose draft or published versions use the asset (ids are UUIDs, so a text match is exact). */
export async function usage(assetId: string) {
  const needle = `%"${assetId}"%`;
  const [drafts, snapshots] = await Promise.all([
    db
      .selectDistinct({ id: schema.publications.id, name: schema.publications.name })
      .from(schema.publicationPages)
      .innerJoin(schema.publications, eq(schema.publications.id, schema.publicationPages.publicationId))
      .where(like(sql`${schema.publicationPages.overlays}::text`, needle)),
    db
      .selectDistinct({ id: schema.publications.id, name: schema.publications.name })
      .from(schema.publicationSnapshots)
      .innerJoin(schema.publications, eq(schema.publications.id, schema.publicationSnapshots.publicationId))
      .where(like(sql`${schema.publicationSnapshots.data}::text`, needle)),
  ]);
  const byId = new Map([...drafts, ...snapshots].map((p) => [p.id, p.name]));
  return [...byId.values()];
}

/** Asset ids referenced by hotspots (image, slideshow, uploaded video). */
export function assetIdsIn(pages: { overlays: { items: { action: Record<string, unknown> & { type: string } }[] } }[]) {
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
export async function viewerAssets(workspaceId: string, ids: string[]): Promise<Record<string, ViewerAsset>> {
  if (ids.length === 0) return {};
  const rows = await db
    .select()
    .from(a)
    .where(and(eq(a.workspaceId, workspaceId), inArray(a.id, ids)));
  return Object.fromEntries(rows.map((r) => [r.id, { kind: r.kind, ...assetUrls(r), width: r.width, height: r.height }]));
}
