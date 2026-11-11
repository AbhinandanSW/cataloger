import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db/client";
import { createApiKeyBody, type ApiKeySummary, type CreatedApiKey } from "@/types/api";
import { newApiKey } from "../_lib/apiKeys";
import { requireWorkspaceRole, requireWorkspaceRoleById } from "../_lib/auth";
import { created, json, noContent, notFound, parseBody } from "../_lib/http";
import { requireFeature, requireRoom } from "../_lib/plan";
import type { AuthedContext } from "../_lib/router";

/** API keys of a workspace. Managing keys needs admin; keys themselves can never do it. */

const k = schema.apiKeys;

async function summaries(workspaceId: string, id?: string): Promise<ApiKeySummary[]> {
  const rows = await db
    .select({ key: k, creator: schema.users.name })
    .from(k)
    .leftJoin(schema.users, eq(schema.users.id, k.createdBy))
    .where(and(eq(k.workspaceId, workspaceId), id ? eq(k.id, id) : undefined))
    .orderBy(desc(k.createdAt));
  return rows.map(({ key, creator }) => ({
    id: key.id,
    name: key.name,
    prefix: key.prefix,
    access: key.access,
    createdBy: creator,
    createdAt: key.createdAt.toISOString(),
    lastUsedAt: key.lastUsedAt?.toISOString() ?? null,
    revokedAt: key.revokedAt?.toISOString() ?? null,
  }));
}

/** GET /workspaces/:ws/api-keys — All keys, newest first (revoked ones included, marked). */
export async function list({ user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "admin");
  return json(await summaries(workspace.id));
}

/** POST /workspaces/:ws/api-keys — New key; the full key is in this response only. */
export async function create({ req, user, params }: AuthedContext): Promise<Response> {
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

/** DELETE /api-keys/:id — Revoke. The key stops working at once; the record stays for the log. */
export async function revoke({ user, params }: AuthedContext): Promise<Response> {
  const [row] = await db.select({ workspaceId: k.workspaceId }).from(k).where(eq(k.id, params.id));
  if (!row) throw notFound("API key");
  await requireWorkspaceRoleById(user.id, row.workspaceId, "admin", "API key");
  await db.update(k).set({ revokedAt: new Date() }).where(and(eq(k.id, params.id), isNull(k.revokedAt)));
  return noContent();
}
