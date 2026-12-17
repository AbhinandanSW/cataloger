import { db } from "@/server/db/client";
import { a, ASSET_TYPES, EXT, folder, toItem } from "@/server/services/assets";
import { deletePrefix, getFile, moveFile, putFile } from "@/server/services/storage";
import { createAssetBody } from "@/types/api";
import type { AssetKind } from "@/types/enums";
import sharp from "sharp";
import { requireWorkspaceRole } from "@/server/auth/session";
import { badRequest, created, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requireRoom } from "@/server/services/plan";
import { forgetUpload, requireCompletedUpload, uploadDataKey } from "@/server/services/uploads";

/**
 * POST /workspaces/:ws/assets — Turn a finished upload (PNG, JPEG, WebP or MP4) into an asset.
 * Images get a display and a thumbnail size, so readers never download the original.
 */
export async function create_asset({ req, user, params }: AuthedContext): Promise<Response> {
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
