import { db } from "@/server/db/client";
import { a, ASSET_TYPES, EXT, folder, to_item } from "@/server/services/assets";
import { delete_prefix, get_file, put_file } from "@/server/services/storage";
import { create_asset_body } from "@/types/api";
import type { AssetKind } from "@/types/enums";
import sharp from "sharp";
import { require_workspace_role } from "@/server/auth/session";
import { rate_limit } from "@/server/http/rate_limit";
import { bad_request, created, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { claim_upload, require_completed_upload } from "@/server/services/uploads";

/**
 * POST /workspaces/:ws/assets — Turn a finished upload (PNG, JPEG, WebP or MP4) into an asset.
 * Images get a display and a thumbnail size, so readers never download the original.
 */
export async function create_asset({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "editor");
  const body = await parse_body(req, create_asset_body);
  await rate_limit(`asset:${user.id}`, 300, 60 * 60_000, "Too many files added in the last hour. Try again later."); // each one is decoded and resized here
  const checked = await require_completed_upload(body.uploadKey, user.id, ASSET_TYPES);
  const id = crypto.randomUUID();
  const kind: AssetKind = checked.contentType === "video/mp4" ? "video" : "image";
  const base = folder({ workspaceId: workspace.id, id });
  const file_key = `${base}/original.${EXT[checked.contentType]}`;
  const upload = await claim_upload(body.uploadKey, checked, file_key);

  let width: number | null = null;
  let height: number | null = null;
  if (kind === "image") {
    try {
      const original = sharp(await get_file(file_key), { failOn: "error", limitInputPixels: 60_000_000 }).rotate(); // respect EXIF orientation; 60 MP cap, as for catalog images
      const meta = await original.metadata();
      const rotated = (meta.orientation ?? 1) >= 5;
      width = (rotated ? meta.height : meta.width) ?? null;
      height = (rotated ? meta.width : meta.height) ?? null;
      const [display, thumb] = await Promise.all([
        original.clone().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true }).webp({ quality: 84 }).toBuffer(),
        original.clone().resize({ width: 400, height: 400, fit: "inside", withoutEnlargement: true }).webp({ quality: 72 }).toBuffer(),
      ]);
      await Promise.all([put_file(`${base}/display.webp`, display), put_file(`${base}/thumb.webp`, thumb)]);
    } catch {
      await delete_prefix(base);
      throw bad_request("This image could not be read. Try a PNG, JPEG or WebP file.");
    }
  }

  const [row] = await db
    .insert(a)
    .values({
      id,
      workspaceId: workspace.id,
      kind,
      fileKey: file_key,
      fileName: upload.fileName.slice(0, 200),
      mime: upload.contentType,
      size: upload.size ?? 0,
      width,
      height,
      createdBy: user.id,
    })
    .returning();
  return created(to_item(row));
}
