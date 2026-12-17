import { randomBytes } from "node:crypto";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import type { WorkspaceRole } from "@/types/enums";
import type { PublicUser } from "@/types/models";
import { hashToken } from "@/server/services/password";
import { planOf } from "../services/plan";
import { HttpError } from "../http/responses";

/**
 * API keys for server-to-server calls: `Authorization: Bearer fbk_…`.
 *
 * A key acts like a member of exactly one workspace: "read" keys as a viewer, "write" keys
 * as an editor (never admin: keys cannot manage members, settings or other keys). Inside the
 * API a key appears as a user whose id is `apikey:<id>`; the workspace access checks
 * (auth.ts, publications.ts) recognise that id and use the key's workspace and access.
 * Only routes marked `apiKey: true` accept keys (server/routes.ts).
 */

export const API_KEY_PREFIX = "fbk_";
const ID_PREFIX = "apikey:";

export function newApiKey() {
  const key = `${API_KEY_PREFIX}${randomBytes(30).toString("base64url")}`;
  return { key, prefix: key.slice(0, 12), keyHash: hashToken(key) };
}

export const isApiKeyUser = (userId: string) => userId.startsWith(ID_PREFIX);
export const apiKeyIdOf = (userId: string) => userId.slice(ID_PREFIX.length);
export const roleForAccess = (access: "read" | "write"): WorkspaceRole => (access === "write" ? "editor" : "viewer");

/** The bearer token of a request, if it looks like an API key. */
export function bearerApiKey(req: Request): string | null {
  const header = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(header);
  return m && m[1].startsWith(API_KEY_PREFIX) ? m[1] : null;
}

/**
 * Resolves an API key to its pseudo-user. Throws 401 for unknown or revoked keys and 403 when
 * the workspace's plan no longer includes API access. Records last use (at most once a minute).
 */
export async function userFromApiKey(key: string): Promise<PublicUser> {
  const [row] = await db
    .select({ key: schema.apiKeys, workspace: schema.workspaces })
    .from(schema.apiKeys)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.apiKeys.workspaceId))
    .where(and(eq(schema.apiKeys.keyHash, hashToken(key)), isNull(schema.apiKeys.revokedAt)));
  if (!row) throw new HttpError(401, "invalid_api_key", "This API key is not valid or was revoked.");
  if (!planOf(row.workspace).features.apiAccess) {
    throw new HttpError(403, "plan_limit", "API access is not included in this workspace's plan.", { feature: "apiAccess" });
  }
  const minuteAgo = new Date(Date.now() - 60_000);
  await db
    .update(schema.apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(schema.apiKeys.id, row.key.id), or(isNull(schema.apiKeys.lastUsedAt), lt(schema.apiKeys.lastUsedAt, minuteAgo))));
  return { id: `${ID_PREFIX}${row.key.id}`, email: `api-key+${row.key.prefix}@${row.workspace.slug}`, name: `API key "${row.key.name}"` };
}

/** Workspace id and role of an API key pseudo-user, or null if the key is gone. */
export async function apiKeyAccess(userId: string): Promise<{ workspaceId: string; role: WorkspaceRole } | null> {
  const [row] = await db
    .select({ workspaceId: schema.apiKeys.workspaceId, access: schema.apiKeys.access })
    .from(schema.apiKeys)
    .where(and(eq(schema.apiKeys.id, apiKeyIdOf(userId)), isNull(schema.apiKeys.revokedAt)));
  return row ? { workspaceId: row.workspaceId, role: roleForAccess(row.access) } : null;
}

/**
 * The real user to record as having done something (e.g. `published_by`): the person,
 * or for an API key the member who created it (the workspace owner if they are gone).
 */
export async function actingUserId(user: PublicUser, workspace: { ownerId: string }): Promise<string> {
  if (!isApiKeyUser(user.id)) return user.id;
  const [row] = await db.select({ createdBy: schema.apiKeys.createdBy }).from(schema.apiKeys).where(eq(schema.apiKeys.id, apiKeyIdOf(user.id)));
  return row?.createdBy ?? workspace.ownerId;
}
