import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_publication, to_detail } from "@/server/services/publications";

/** GET /publications/:id — Publication details. */
export async function get_publication({ user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await require_publication(user.id, params.id, "viewer");
  return json(await to_detail(pub, workspace.slug));
}
