import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import sharp from "sharp";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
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

/** True for loopback, private, link-local, carrier-grade NAT, multicast and other non-public addresses. */
export function is_private_address(ip: string): boolean {
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (isIP(v4) === 4) {
    const [a, b] = v4.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const x = ip.toLowerCase();
  return x === "::" || x === "::1" || x.startsWith("fc") || x.startsWith("fd") || /^fe[89ab]/.test(x) || x.startsWith("ff");
}

async function assert_public_url(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only web addresses can be fetched");
  if (url.username || url.password) throw new Error("Addresses with a login are not fetched");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addresses.length === 0 || addresses.some((a) => is_private_address(a.address))) throw new Error("That address is not on the public internet");
  return url;
}

/** Fetches a public image (see the rules above); null when it cannot be had. */
export async function fetch_public_image(raw: string): Promise<Buffer | null> {
  try {
    let url = await assert_public_url(raw);
    for (let hop = 0; hop <= 3; hop++) {
      const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "image/*" } });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        url = await assert_public_url(new URL(res.headers.get("location")!, url).toString());
        continue;
      }
      if (!res.ok || !res.body) return null;
      const type = res.headers.get("content-type") ?? "";
      if (type && !type.startsWith("image/")) return null;
      if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return null;
      const chunks: Uint8Array[] = [];
      let size = 0;
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        size += chunk.byteLength;
        if (size > MAX_BYTES) return null;
        chunks.push(chunk);
      }
      return Buffer.concat(chunks);
    }
    return null;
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
