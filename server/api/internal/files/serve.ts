import { file_info, mime_for, remote, signed_get_url, stream_file } from "@/server/services/storage";
import { Readable } from "node:stream";
import { not_found } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/**
 * GET /files/*key — Streams a stored file (page images, assets).
 * TODO(auth): uploads/ and pages of draft publications should require a member session;
 * fine for local development.
 */
export async function serve_file({ req, params }: HandlerContext): Promise<Response> {
  const key = params.key;
  if (remote) {
    // Object storage serves the bytes (and ranges) itself; send the browser there.
    let url: string;
    try {
      url = await signed_get_url(key, 3600);
    } catch {
      throw not_found("File");
    }
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=600" } });
  }
  let info: { size: number } | null = null;
  try {
    info = await file_info(key);
  } catch {
    throw not_found("File"); // invalid key
  }
  if (!info) throw not_found("File");

  // Page image and asset keys contain ids, so a key's bytes never change.
  const cache = key.startsWith("pages/") || key.startsWith("assets/") ? "public, max-age=31536000, immutable" : "private, max-age=60";
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    // "bytes=100-", "bytes=100-199" or "bytes=-500" (last 500 bytes)
    let start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]));
    let end = range[1] && range[2] ? Number(range[2]) : info.size - 1;
    end = Math.min(end, info.size - 1);
    if (start > end || start >= info.size) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${info.size}` } });
    }
    start = Math.max(0, start);
    const body = Readable.toWeb(stream_file(key, { start, end })) as ReadableStream;
    return new Response(body, {
      status: 206,
      headers: {
        "Content-Type": mime_for(key),
        "Content-Length": String(end - start + 1),
        "Content-Range": `bytes ${start}-${end}/${info.size}`,
        "Accept-Ranges": "bytes",
        "Cache-Control": cache,
      },
    });
  }
  const body = Readable.toWeb(stream_file(key)) as ReadableStream;
  return new Response(body, {
    headers: {
      "Content-Type": mime_for(key),
      "Content-Length": String(info.size),
      "Accept-Ranges": "bytes",
      "Cache-Control": cache,
    },
  });
}
