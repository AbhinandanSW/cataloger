import { list_pages } from "@/server/api/internal/pages/list";
import { apply_page_order } from "@/server/services/page_order";
import { reorder_pages_body } from "@/types/api";
import { bad_request, conflict, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { load_draft_pages, require_publication } from "@/server/services/publications";

/**
 * POST /publications/:id/pages/reorder — New page order as page ids; pages left out are deleted.
 * Page jumps, the table of contents and product refs follow their pages. Returns the pages.
 */
export async function reorder_pages({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub } = await require_publication(user.id, params.id, "editor");
  const body = await parse_body(req, reorder_pages_body);
  if (pub.processingStatus !== "ready") throw conflict("Wait until the PDF has finished converting.");
  const current = await load_draft_pages(pub.id);
  const known = new Set(current.map((r) => r.id));
  if (new Set(body.order).size !== body.order.length) throw bad_request("A page appears twice in the new order");
  if (body.order.some((id) => !known.has(id))) {
    throw conflict("The pages changed somewhere else. Reload to see the latest pages.");
  }
  await apply_page_order(pub.id, body.order);
  return list_pages({ user, params } as AuthedContext);
}
