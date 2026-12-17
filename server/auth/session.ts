import { and, asc, eq, gt, lt, type SQL } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import { hashToken, newSessionToken } from "@/server/services/password";
import { hasRole } from "@/common/roles";
import { SESSION_COOKIE } from "@/common/session";
import type { PublicUser, Workspace } from "@/types/models";
import type { WorkspaceRole } from "@/types/enums";
import type { WorkspaceSummary } from "@/types/api";
import { apiKeyAccess, isApiKeyUser } from "./api_keys";
import { forbidden, notFound } from "../http/responses";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

/** The router hands handlers a plain Request (no NextRequest.cookies), so parse the header. */
export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

/** Returns the signed-in user for this request, or null. */
export async function getSessionUser(req: Request): Promise<PublicUser | null> {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return null;
  const [row] = await db
    .select({ id: schema.users.id, email: schema.users.email, name: schema.users.name })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.tokenHash, hashToken(token)), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  return row ?? null;
}

/** Token hash of the request's session cookie, if any (to keep "this" session). */
export function currentSessionHash(req: Request): string | null {
  const token = readCookie(req, SESSION_COOKIE);
  return token ? hashToken(token) : null;
}

/** Creates a session row and returns the Set-Cookie header value. Also prunes expired sessions. */
export async function createSession(userId: string): Promise<string> {
  const { token, tokenHash } = newSessionToken();
  await db.transaction(async (tx) => {
    await tx.delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));
    await tx.insert(schema.sessions).values({ userId, tokenHash, expiresAt: new Date(Date.now() + SESSION_TTL_MS) });
  });
  return sessionCookie(token);
}

/** Deletes the session belonging to this request's cookie (if any). */
export async function destroySession(req: Request): Promise<void> {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, hashToken(token)));
}

/** Set-Cookie header value for a session (httpOnly, SameSite=Lax). */
function sessionCookie(token: string, maxAgeMs = SESSION_TTL_MS): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(maxAgeMs / 1000)}${secure}`;
}

export const clearSessionCookie = () => sessionCookie("", 0);

// ---- workspace access ------------------------------------------------------

export type WorkspaceAccess = { workspace: Workspace; role: WorkspaceRole };

async function loadAccess(userId: string, where: SQL): Promise<WorkspaceAccess | undefined> {
  if (isApiKeyUser(userId)) {
    // An API key: its own workspace only, with the key's access as the role.
    const key = await apiKeyAccess(userId);
    if (!key) return undefined;
    const [ws] = await db
      .select()
      .from(schema.workspaces)
      .where(and(eq(schema.workspaces.id, key.workspaceId), where))
      .limit(1);
    return ws ? { workspace: ws, role: key.role } : undefined;
  }
  const [row] = await db
    .select({ workspace: schema.workspaces, role: schema.workspaceMembers.role })
    .from(schema.workspaces)
    .innerJoin(
      schema.workspaceMembers,
      and(eq(schema.workspaceMembers.workspaceId, schema.workspaces.id), eq(schema.workspaceMembers.userId, userId)),
    )
    .where(where)
    .limit(1);
  return row;
}

/**
 * Throws 404 for non-members (named after the resource being looked up, so its
 * existence is not leaked) and 403 when the role is too low.
 */
export function checkRole<T extends { role: WorkspaceRole | null }>(
  access: T | undefined,
  minRole: WorkspaceRole,
  what: string,
): T & { role: WorkspaceRole } {
  if (!access || !access.role) throw notFound(what);
  if (!hasRole(access.role, minRole)) throw forbidden();
  return access as T & { role: WorkspaceRole };
}

/** Loads a workspace by slug and checks the user's role in it. */
export async function requireWorkspaceRole(userId: string, workspaceSlug: string, minRole: WorkspaceRole) {
  return checkRole(await loadAccess(userId, eq(schema.workspaces.slug, workspaceSlug)), minRole, "Workspace");
}

/** Same as requireWorkspaceRole, by workspace id; `what` names the resource in the 404. */
export async function requireWorkspaceRoleById(
  userId: string,
  workspaceId: string,
  minRole: WorkspaceRole,
  what = "Workspace",
) {
  return checkRole(await loadAccess(userId, eq(schema.workspaces.id, workspaceId)), minRole, what);
}

/** The user's role in a workspace, or null when not a member. Never throws. */
export async function getWorkspaceRole(userId: string | undefined, workspaceId: string): Promise<WorkspaceRole | null> {
  if (!userId) return null;
  return (await loadAccess(userId, eq(schema.workspaces.id, workspaceId)))?.role ?? null;
}

/** Workspaces the user belongs to, with their role (used by /me and /workspaces). */
export function listUserWorkspaces(userId: string): Promise<WorkspaceSummary[]> {
  return db
    .select({
      id: schema.workspaces.id,
      name: schema.workspaces.name,
      slug: schema.workspaces.slug,
      role: schema.workspaceMembers.role,
    })
    .from(schema.workspaceMembers)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.workspaceMembers.workspaceId))
    .where(eq(schema.workspaceMembers.userId, userId))
    .orderBy(asc(schema.workspaces.name));
}
