import { db, schema } from "@/server/db/client";
import { fileUrl } from "@/server/services/storage";
import { readerSettings, snapshotMeta, snapshotToc, viewerSource } from "@/server/services/viewer";
import {
    type ViewerManifest,
    type ViewerPageMeta,
} from "@/types/api";
import { and, asc, eq, gt } from "drizzle-orm";
import { json } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/**
 * GET /v/:ws/:slug/manifest — Everything except the page contents: publication, settings,
 * table of contents, and each page's size + thumbnail. Pages come from /pages in chunks.
 * `?preview=1` (team members) shows the current draft.
 */
export async function get_manifest({ req, params, query, user }: HandlerContext): Promise<Response> {
  const { pub, workspace, member, source } = await viewerSource(req, params, query.get("preview") === "1", user?.id);

  let pages: ViewerPageMeta[];
  let toc = pub.toc;
  if (source.kind === "snapshot") {
    pages = (await snapshotMeta(source.snapshotId)).map((p) => ({ ...p, thumb: p.thumb ?? "" }));
    toc = await snapshotToc(source.snapshotId);
  } else {
    const rows = await db
      .select({
        pageNumber: schema.publicationPages.pageNumber,
        width: schema.publicationPages.width,
        height: schema.publicationPages.height,
        imageKeys: schema.publicationPages.imageKeys,
      })
      .from(schema.publicationPages)
      .where(and(eq(schema.publicationPages.publicationId, pub.id), gt(schema.publicationPages.pageNumber, 0)))
      .orderBy(asc(schema.publicationPages.pageNumber));
    pages = rows.flatMap((r) => (r.imageKeys ? [{ pageNumber: r.pageNumber, width: r.width, height: r.height, thumb: fileUrl(r.imageKeys.thumb) }] : []));
  }

  const version = source.kind === "snapshot" ? source.version : null;
  const body: ViewerManifest = {
    publication: { id: pub.id, name: pub.name, slug: pub.slug, layout: pub.layout, pageCount: pages.length },
    workspace: { name: workspace.name, slug: workspace.slug },
    version,
    pages,
    toc,
    settings: readerSettings(workspace, { ...workspace.settings, ...pub.settings }),
  };
  return json(body, {
    headers: { "Cache-Control": version != null && !member && !pub.passwordHash ? "public, max-age=60" : "private, no-store" },
  });
}
