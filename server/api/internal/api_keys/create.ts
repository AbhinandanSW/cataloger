import { db } from "@/server/db/client";
import { k, summaries } from "@/server/services/api_keys";
import { createApiKeyBody, type CreatedApiKey } from "@/types/api";
import { newApiKey } from "@/server/auth/api_keys";
import { requireWorkspaceRole } from "@/server/auth/session";
import { created, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requireFeature, requireRoom } from "@/server/services/plan";

/** POST /workspaces/:ws/api-keys — New key; the full key is in this response only. */
export async function create_api_key({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "admin");
  const body = await parseBody(req, createApiKeyBody);
  requireFeature(workspace, "apiAccess");
  await requireRoom(workspace, "apiKeys");
  const { key, prefix, keyHash } = newApiKey();
  const [row] = await db
    .insert(k)
    .values({ workspaceId: workspace.id, name: body.name, prefix, keyHash, access: body.access, createdBy: user.id })
    .returning({ id: k.id });
  const res: CreatedApiKey = { apiKey: (await summaries(workspace.id, row.id))[0], key };
  return created(res);
}
