import { findOrder, toDetail } from "@/server/services/orders";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /orders/:id */
export async function get_order({ user, params }: AuthedContext): Promise<Response> {
  return json(toDetail(await findOrder(user.id, params.id, "viewer")));
}
