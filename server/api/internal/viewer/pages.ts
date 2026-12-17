import { assetIdsIn, viewerAssets } from "@/server/services/assets";
import { snapshotChunk, viewerSource } from "@/server/services/viewer";
import {
    viewerPagesQuery,
    type ViewerPage,
    type ViewerPagesChunk,
} from "@/types/api";
import { json, parseParams } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";
import { draftViewerPages } from "@/server/services/publications";

/**
 * GET /v/:ws/:slug/pages?from=1&count=24 — Full pages (image URLs + hotspots) and the media
 * they use. Published chunks never change for a version (`&v=` is in the URL), so they cache
 * for a day; drafts are never cached.
 */
export async function get_pages({ req, params, query, user }: HandlerContext): Promise<Response> {
  const q = parseParams(Object.fromEntries(query), viewerPagesQuery);
  const { pub, workspace, member, source } = await viewerSource(req, params, q.preview === "1", user?.id);

  let list: ViewerPage[];
  if (source.kind === "snapshot") {
    list = await snapshotChunk(source.snapshotId, q.from, q.count);
  } else {
    list = await draftViewerPages(pub.id, { from: q.from, count: q.count });
  }

  const body: ViewerPagesChunk = { pages: list, assets: await viewerAssets(workspace.id, assetIdsIn(list)) };
  const cacheable = source.kind === "snapshot" && !member && !pub.passwordHash;
  return json(body, { headers: { "Cache-Control": cacheable ? "public, max-age=86400" : "private, no-store" } });
}
