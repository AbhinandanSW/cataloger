import { db, schema } from "@/server/db/client";
import { file_url } from "@/server/services/storage";
import { reader_settings, snapshot_meta, snapshot_toc, viewer_source } from "@/server/services/viewer";
import {
    type ViewerManifest,
    type ViewerPageMeta,
} from "@/types/api";
import { and, asc, eq, gt } from "drizzle-orm";
import { CACHE_PRIVATE, CACHE_PUBLISHED } from "@/server/http/cache_headers";
import { json } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/**
 * GET /v/:ws/:slug/manifest — Everything except the page contents: publication, settings,
 * table of contents, and each page's size + thumbnail. Pages come from /pages in chunks.
 * `?preview=1` (team members) shows the current draft.
 */
export async function get_manifest({ req, params, query, user }: HandlerContext): Promise<Response> {
  const { pub, workspace, member, source } = await viewer_source(req, params, query.get("preview") === "1", user?.id);

  let pages: ViewerPageMeta[];
  let toc = pub.toc;
  if (source.kind === "snapshot") {
    pages = (await snapshot_meta(source.snapshotId)).map((p) => ({ ...p, thumb: p.thumb ?? "" }));
    toc = await snapshot_toc(source.snapshotId);
  } else {
    const rows = await db
      .select({
        pageNumber: schema.publication_pages.pageNumber,
        width: schema.publication_pages.width,
        height: schema.publication_pages.height,
        imageKeys: schema.publication_pages.imageKeys,
      })
      .from(schema.publication_pages)
      .where(and(eq(schema.publication_pages.publicationId, pub.id), gt(schema.publication_pages.pageNumber, 0)))
      .orderBy(asc(schema.publication_pages.pageNumber));
    pages = rows.flatMap((r) => (r.imageKeys ? [{ pageNumber: r.pageNumber, width: r.width, height: r.height, thumb: file_url(r.imageKeys.thumb) }] : []));
  }

  const version = source.kind === "snapshot" ? source.version : null;
  const body: ViewerManifest = {
    publication: { id: pub.id, name: pub.name, slug: pub.slug, layout: pub.layout, pageCount: pages.length },
    workspace: { name: workspace.name, slug: workspace.slug },
    version,
    pages,
    toc,
    settings: reader_settings(workspace, { ...workspace.settings, ...pub.settings }),
  };
  return json(body, {
    headers: { "Cache-Control": version != null && !member && !pub.passwordHash ? CACHE_PUBLISHED : CACHE_PRIVATE },
  });
}
