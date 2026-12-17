import { and, desc, eq, inArray, like, sql } from "drizzle-orm";
import sharp from "sharp";
import { db, schema } from "@/db/client";
import { createAssetBody, listAssetsQuery, updateAssetBody, type AssetItem, type ViewerAsset } from "@/types/api";
import type { AssetKind } from "@/types/enums";
import { deletePrefix, fileUrl, getFile, moveFile, putFile } from "@/server/services/storage";
import { requireWorkspaceRole, requireWorkspaceRoleById } from "../_lib/auth";
import { badRequest, conflict, containsText, created, json, noContent, notFound, parseBody, parseParams } from "../_lib/http";
import { requireRoom } from "../_lib/plan";
import type { AuthedContext } from "../_lib/router";
import { forgetUpload, requireCompletedUpload, uploadDataKey } from "../uploads/handler";

/**
 * Media library: images and videos a workspace uses in hotspots.
 * Files live under assets/<workspaceId>/<assetId>/:
 *   original.<ext>   what was uploaded
 *   display.webp     images: at most 2000 px, what readers see
 *   thumb.webp       images: 400 px, for pickers and lists
 */

const a = schema.assets;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
const ASSET_TYPES = [...IMAGE_TYPES, "video/mp4"] as const;
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "video/mp4": "mp4" };

const folder = (row: { workspaceId: string; id: string }) => `assets/${row.workspaceId}/${row.id}`;

/** Public URLs for an asset row. */
export function assetUrls(row: { workspaceId: string; id: string; kind: AssetKind; fileKey: string }) {
  if (row.kind === "video") return { url: fileUrl(row.fileKey), thumbUrl: null };
  return { url: fileUrl(`${folder(row)}/display.webp`), thumbUrl: fileUrl(`${folder(row)}/thumb.webp`) };
}

const toItem = (row: typeof a.$inferSelect): AssetItem => ({
  id: row.id,
  kind: row.kind,
  fileName: row.fileName,
  ...assetUrls(row),
  width: row.width,
  height: row.height,
  size: row.size,
  createdAt: row.createdAt.toISOString(),
});

/** GET /workspaces/:ws/assets — Images and videos, newest first; ?kind=image|video&q=name. */
export async function list({ user, params, query }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "viewer");
  const q = parseParams(Object.fromEntries(query), listAssetsQuery);
  const rows = await db
    .select()
    .from(a)
    .where(and(eq(a.workspaceId, workspace.id), q.kind ? eq(a.kind, q.kind) : undefined, q.q ? containsText(a.fileName, q.q) : undefined))
    .orderBy(desc(a.createdAt))
    .limit(500);
  return json(rows.map(toItem));
}

/**
 * POST /workspaces/:ws/assets — Turn a finished upload (PNG, JPEG, WebP or MP4) into an asset.
 * Images get a display and a thumbnail size, so readers never download the original.
 */
export async function create({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "editor");
  const body = await parseBody(req, createAssetBody);
  const upload = await requireCompletedUpload(body.uploadKey, user.id, ASSET_TYPES);
  await requireRoom(workspace, "storageMb", upload.size ?? 0);
  const id = crypto.randomUUID();
  const kind: AssetKind = upload.contentType === "video/mp4" ? "video" : "image";
  const base = folder({ workspaceId: workspace.id, id });
  const fileKey = `${base}/original.${EXT[upload.contentType]}`;
  await moveFile(uploadDataKey(body.uploadKey), fileKey);

  let width: number | null = null;
  let height: number | null = null;
  if (kind === "image") {
    try {
      const original = sharp(await getFile(fileKey), { failOn: "error" }).rotate(); // respect EXIF orientation
      const meta = await original.metadata();
      const rotated = (meta.orientation ?? 1) >= 5;
      width = (rotated ? meta.height : meta.width) ?? null;
      height = (rotated ? meta.width : meta.height) ?? null;
      const [display, thumb] = await Promise.all([
        original.clone().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true }).webp({ quality: 84 }).toBuffer(),
        original.clone().resize({ width: 400, height: 400, fit: "inside", withoutEnlargement: true }).webp({ quality: 72 }).toBuffer(),
      ]);
      await Promise.all([putFile(`${base}/display.webp`, display), putFile(`${base}/thumb.webp`, thumb)]);
    } catch {
      await deletePrefix(base);
      await forgetUpload(body.uploadKey);
      throw badRequest("This image could not be read. Try a PNG, JPEG or WebP file.");
    }
  }
  await forgetUpload(body.uploadKey);

  const [row] = await db
    .insert(a)
    .values({
      id,
      workspaceId: workspace.id,
      kind,
      fileKey,
      fileName: upload.fileName.slice(0, 200),
      mime: upload.contentType,
      size: upload.size ?? 0,
      width,
      height,
      createdBy: user.id,
    })
    .returning();
  return created(toItem(row));
}

async function requireAsset(userId: string, id: string, minRole: "viewer" | "editor") {
  const [row] = await db.select().from(a).where(eq(a.id, id));
  if (!row) throw notFound("Asset");
  await requireWorkspaceRoleById(userId, row.workspaceId, minRole, "Asset");
  return row;
}

/** PATCH /assets/:id — Rename. */
export async function update({ req, user, params }: AuthedContext): Promise<Response> {
  const row = await requireAsset(user.id, params.id, "editor");
  const body = await parseBody(req, updateAssetBody);
  const [updated] = await db.update(a).set({ fileName: body.fileName }).where(eq(a.id, row.id)).returning();
  return json(toItem(updated));
}

/** Publications whose draft or published versions use the asset (ids are UUIDs, so a text match is exact). */
async function usage(assetId: string) {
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

/** DELETE /assets/:id — Delete, unless a publication (draft or any published version) still uses it. */
export async function remove({ user, params }: AuthedContext): Promise<Response> {
  const row = await requireAsset(user.id, params.id, "editor");
  const usedBy = await usage(row.id);
  if (usedBy.length) {
    throw conflict(`Still used in ${usedBy.slice(0, 3).join(", ")}${usedBy.length > 3 ? ` and ${usedBy.length - 3} more` : ""}. Remove it from those hotspots first.`, {
      publications: usedBy,
    });
  }
  await db.delete(a).where(eq(a.id, row.id));
  await deletePrefix(folder(row));
  return noContent();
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
