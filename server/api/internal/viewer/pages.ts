import { asset_ids_in, viewer_assets } from "@/server/services/assets";
import { viewer_source } from "@/server/services/viewer";
import {
    viewer_pages_query,
    type ViewerPage,
    type ViewerPagesChunk,
} from "@/types/api";
import { CACHE_PRIVATE, CACHE_PUBLISHED, CACHE_VERSIONED } from "@/server/http/cache_headers";
import { json, parse_params } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";
import { draft_viewer_pages } from "@/server/services/publications";

/**
 * GET /v/:ws/:slug/pages?from=1&count=24 — Full pages (image URLs + hotspots) and the media
 * they use. A published chunk never changes for its version, so when the URL's `&v=` is the
 * version served the browser keeps it for a day; with an old or missing `v` only briefly. Drafts,
 * members and password-protected catalogs are never cached.
 */
export async function get_pages({ req, params, query, user }: HandlerContext): Promise<Response> {
  const q = parse_params(Object.fromEntries(query), viewer_pages_query);
  const { pub, workspace, member, source } = await viewer_source(req, params, q.preview === "1", user?.id);

  let list: ViewerPage[];
  if (source.kind === "snapshot") {
    list = source.snapshot.pages.slice(q.from - 1, q.from - 1 + q.count);
  } else {
    list = await draft_viewer_pages(pub.id, { from: q.from, count: q.count });
  }

  const body: ViewerPagesChunk = { pages: list, assets: await viewer_assets(workspace.id, asset_ids_in(list)) };
  const cacheable = source.kind === "snapshot" && !member && !pub.passwordHash;
  const versioned = source.kind === "snapshot" && q.v === String(source.snapshot.version);
  return json(body, { headers: { "Cache-Control": !cacheable ? CACHE_PRIVATE : versioned ? CACHE_VERSIONED : CACHE_PUBLISHED } });
}
