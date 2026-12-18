import { type EditorPage } from "@/types/api";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { image_urls, load_draft_pages, require_publication } from "@/server/services/publications";

/** GET /publications/:id/pages — All pages with image URLs and draft overlays. */
export async function list_pages({ user, params }: AuthedContext): Promise<Response> {
  const { pub } = await require_publication(user.id, params.id, "viewer");
  const rows = await load_draft_pages(pub.id);
  const pages: EditorPage[] = rows.map((r) => ({
    id: r.id,
    pageNumber: r.pageNumber,
    width: r.width,
    height: r.height,
    images: image_urls(r.imageKeys),
    overlays: r.overlays,
    overlaysVersion: r.overlaysVersion,
  }));
  return json(pages);
}
