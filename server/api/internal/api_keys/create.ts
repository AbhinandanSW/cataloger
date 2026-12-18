import { db } from "@/server/db/client";
import { k, summaries } from "@/server/services/api_keys";
import { create_api_key_body, type CreatedApiKey } from "@/types/api";
import { new_api_key } from "@/server/auth/api_keys";
import { require_workspace_role } from "@/server/auth/session";
import { created, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_feature, require_room } from "@/server/services/plan";

/** POST /workspaces/:ws/api-keys — New key; the full key is in this response only. */
export async function create_api_key({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "admin");
  const body = await parse_body(req, create_api_key_body);
  require_feature(workspace, "apiAccess");
  await require_room(workspace, "apiKeys");
  const { key, prefix, keyHash } = new_api_key();
  const [row] = await db
    .insert(k)
    .values({ workspaceId: workspace.id, name: body.name, prefix, keyHash, access: body.access, createdBy: user.id })
    .returning({ id: k.id });
  const res: CreatedApiKey = { apiKey: (await summaries(workspace.id, row.id))[0], key };
  return created(res);
}
