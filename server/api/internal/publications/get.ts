import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requirePublication, toDetail } from "@/server/services/publications";

/** GET /publications/:id — Publication details. */
export async function get_publication({ user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "viewer");
  return json(await toDetail(pub, workspace.slug));
}
