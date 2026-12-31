import { eq } from "drizzle-orm";
import { Readable } from "node:stream";
import { get_workspace_role } from "@/server/auth/session";
import { is_unlocked } from "@/server/auth/viewer_access";
import { db, schema } from "@/server/db/client";
import { CACHE_FILE } from "@/server/http/cache_headers";
import { not_found } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";
import { load_snapshot } from "@/server/services/snapshots";
import { file_info, file_url, mime_for, remote, signed_get_url, stream_file } from "@/server/services/storage";
import { is_public } from "@/server/services/viewer";

/**
 * Whether this request may load the file. Only page images and media are ever served; PDFs,
 * feeds, uploads and emails have no address.
 *  - pages/<publication>/…   the team, or anyone when the image is in the published version and
 *                            the publication is public and unlocked
 *  - demo/…                  anyone: the sample catalog's product photos
 *  - assets/<workspace>/…    readers get what hotspots show (display sizes, videos); the original
 *                            image, which can hold camera data, is for the team
 */
async function may_read(req: Request, key: string, user_id: string | undefined): Promise<boolean> {
  const [folder, owner, ...rest] = key.split("/");
  if (!owner || rest.length === 0) return false;
  if (folder === "assets") {
    if (!/^original\.(png|jpg|webp)$/.test(rest.at(-1)!)) return true;
    return (await get_workspace_role(user_id, owner)) !== null;
  }
  if (folder === "demo") return true; // the sample catalog's product photos (scripts/demo-data.ts)
  if (folder !== "pages") return false;

  const p = schema.publications;
  const [pub] = await db
    .select({ id: p.id, workspaceId: p.workspaceId, status: p.status, publishedSnapshotId: p.publishedSnapshotId, passwordHash: p.passwordHash })
    .from(p)
    .where(eq(p.id, owner));
  if (!pub) return false;
  if (is_public(pub) && is_unlocked(req, pub) && (await load_snapshot(pub.publishedSnapshotId!))?.images.has(file_url(key))) return true;
  return (await get_workspace_role(user_id, pub.workspaceId)) !== null;
}

/** GET /files/*key — Streams a stored page image or media file. */
export async function serve_file({ req, params, user }: HandlerContext): Promise<Response> {
  const key = params.key;
  if (!(await may_read(req, key, user?.id))) throw not_found("File");

  if (remote) {
    // Object storage serves the bytes (and ranges) itself; send the browser there.
    const url = await signed_get_url(key, 3600).catch(() => null);
    if (!url) throw not_found("File");
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=600" } });
  }

  const info = await file_info(key);
  if (!info) throw not_found("File");
  const headers: Record<string, string> = {
    "Content-Type": mime_for(key),
    "Accept-Ranges": "bytes",
    "Cache-Control": CACHE_FILE,
    "X-Content-Type-Options": "nosniff",
  };
  const send = (range?: { start: number; end: number }) => Readable.toWeb(stream_file(key, range)) as ReadableStream;

  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (!range || !(range[1] || range[2])) return new Response(send(), { headers: { ...headers, "Content-Length": String(info.size) } });

  // "bytes=100-", "bytes=100-199" or "bytes=-500" (last 500 bytes)
  const start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]));
  const end = Math.min(range[1] && range[2] ? Number(range[2]) : info.size - 1, info.size - 1);
  if (start > end || start >= info.size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${info.size}` } });
  return new Response(send({ start, end }), {
    status: 206,
    headers: { ...headers, "Content-Length": String(end - start + 1), "Content-Range": `bytes ${start}-${end}/${info.size}` },
  });
}
