import sharp from "sharp";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import { fetch_public } from "../public_fetch";
import { get_file } from "../storage";
import type { ImageSrc } from "./layout";

/**
 * Pictures for generated catalogs: product images from the feed (fetched from the web) and
 * images from the workspace's Media. Each is shrunk to print size and re-encoded as JPEG so
 * the PDF stays small. Web fetches refuse private and local addresses, follow at most three
 * redirects, stop after 10 s or 12 MB, and only accept images. SERVER ONLY.
 */

export type LoadedImage = { data: Buffer; width: number; height: number };
export type ImageLoader = (src: ImageSrc) => Promise<LoadedImage | null>;

const MAX_BYTES = 12 * 1024 * 1024;
const TIMEOUT_MS = 10_000;

export { is_private_address } from "../public_fetch";

/** Fetches a public image (see the rules above); null when it cannot be had. */
export async function fetch_public_image(raw: string): Promise<Buffer | null> {
  try {
    const { body, content_type } = await fetch_public(raw, { max_bytes: MAX_BYTES, timeout_ms: TIMEOUT_MS, accept: "image/*" });
    if (content_type && !content_type.startsWith("image/")) return null;
    return body;
  } catch {
    return null;
  }
}

/** Shrinks to fit `max` pixels on the long edge, on white, as JPEG. */
export async function to_print_image(input: Buffer, max: number): Promise<LoadedImage | null> {
  try {
    const { data, info } = await sharp(input, { limitInputPixels: 60_000_000 })
      .rotate()
      .resize(max, max, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    return null;
  }
}

// A small cache, so previews of the same catalog do not fetch pictures again.
const cache = new Map<string, Promise<LoadedImage | null>>();
const CACHE_SIZE = 300;

function cached(key: string, load: () => Promise<LoadedImage | null>) {
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit); // most recently used last
    return hit;
  }
  const p = load();
  cache.set(key, p);
  while (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
  return p;
}

/** The loader for one workspace: feed pictures from the web, cover pictures from its Media. */
export function image_loader(workspace_id: string): ImageLoader {
  return (src) => {
    if (src.kind === "url") return cached(`url:${src.url}`, async () => {
      const bytes = await fetch_public_image(src.url);
      return bytes ? to_print_image(bytes, 1000) : null;
    });
    return cached(`asset:${workspace_id}:${src.assetId}`, async () => {
      const [asset] = await db
        .select({ fileKey: schema.assets.fileKey, kind: schema.assets.kind })
        .from(schema.assets)
        .where(and(eq(schema.assets.id, src.assetId), eq(schema.assets.workspaceId, workspace_id)));
      if (!asset || asset.kind !== "image") return null;
      return to_print_image(await get_file(asset.fileKey), 1800);
    });
  };
}
