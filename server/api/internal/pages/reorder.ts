import { list_pages } from "@/server/api/internal/pages/list";
import { applyPageOrder } from "@/server/services/page_order";
import { reorderPagesBody } from "@/types/api";
import { badRequest, conflict, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { loadDraftPages, requirePublication } from "@/server/services/publications";

/**
 * POST /publications/:id/pages/reorder — New page order as page ids; pages left out are deleted.
 * Page jumps, the table of contents and product refs follow their pages. Returns the pages.
 */
export async function reorder_pages({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub } = await requirePublication(user.id, params.id, "editor");
  const body = await parseBody(req, reorderPagesBody);
  if (pub.processingStatus !== "ready") throw conflict("Wait until the PDF has finished converting.");
  const current = await loadDraftPages(pub.id);
  const known = new Set(current.map((r) => r.id));
  if (new Set(body.order).size !== body.order.length) throw badRequest("A page appears twice in the new order");
  if (body.order.some((id) => !known.has(id))) {
    throw conflict("The pages changed somewhere else. Reload to see the latest pages.");
  }
  await applyPageOrder(pub.id, body.order);
  return list_pages({ user, params } as AuthedContext);
}
