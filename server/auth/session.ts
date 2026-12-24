import { and, asc, eq, gt, lt, sql, type SQL } from "drizzle-orm";
import { db, query, schema } from "@/server/db/client";
import { hash_token, new_session_token } from "@/server/services/password";
import { has_role } from "@/common/roles";
import { SESSION_COOKIE } from "@/common/session";
import type { PublicUser, Workspace } from "@/types/models";
import type { WorkspaceRole } from "@/types/enums";
import type { WorkspaceSummary } from "@/types/api";
import { api_key_access, is_api_key_user } from "./api_keys";
import { forbidden, not_found } from "../http/responses";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

/** The router hands handlers a plain Request (no NextRequest.cookies), so parse the header. */
export function read_cookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

/** Returns the signed-in user for this request, or null. */
export async function get_session_user(req: Request): Promise<PublicUser | null> {
  const token = read_cookie(req, SESSION_COOKIE);
  if (!token) return null;
  const [row] = await db
    .select({ id: schema.users.id, email: schema.users.email, name: schema.users.name })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.tokenHash, hash_token(token)), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  return row ?? null;
}

/** Token hash of the request's session cookie, if any (to keep "this" session). */
export function current_session_hash(req: Request): string | null {
  const token = read_cookie(req, SESSION_COOKIE);
  return token ? hash_token(token) : null;
}

/**
 * Creates a session row and returns the Set-Cookie header value; null when the account's
 * password is no longer `password_hash` (the one the caller checked). The row is only written
 * while the user row still has that hash, locked, so a sign-in that was checking the old
 * password while a reset or change committed cannot outlive the sessions that one ended.
 * Also prunes expired sessions.
 */
export async function create_session(user_id: string, password_hash: string): Promise<string | null> {
  const { token, tokenHash } = new_session_token();
  const expires_at = new Date(Date.now() + SESSION_TTL_MS);
  const created = await db.transaction(async (tx) => {
    await tx.delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));
    const rows = await query<{ id: string }>(
      tx,
      sql`INSERT INTO sessions (id, user_id, token_hash, expires_at)
          SELECT ${crypto.randomUUID()}, id, ${tokenHash}, ${expires_at.toISOString()}::timestamptz
          FROM users WHERE id = ${user_id} AND password_hash = ${password_hash}
          FOR SHARE
          RETURNING id`,
    );
    return rows.length > 0;
  });
  return created ? session_cookie(token) : null;
}

/** Deletes the session belonging to this request's cookie (if any). */
export async function destroy_session(req: Request): Promise<void> {
  const token = read_cookie(req, SESSION_COOKIE);
  if (token) await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, hash_token(token)));
}

/** Set-Cookie header value for a session (httpOnly, SameSite=Lax). */
function session_cookie(token: string, max_age_ms = SESSION_TTL_MS): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(max_age_ms / 1000)}${secure}`;
}

export const clear_session_cookie = () => session_cookie("", 0);

// ---- workspace access ------------------------------------------------------

export type WorkspaceAccess = { workspace: Workspace; role: WorkspaceRole };

async function load_access(user_id: string, where: SQL): Promise<WorkspaceAccess | undefined> {
  if (is_api_key_user(user_id)) {
    // An API key: its own workspace only, with the key's access as the role.
    const key = await api_key_access(user_id);
    if (!key) return undefined;
    const [ws] = await db
      .select()
      .from(schema.workspaces)
      .where(and(eq(schema.workspaces.id, key.workspaceId), where))
      .limit(1);
    return ws ? { workspace: ws, role: key.role } : undefined;
  }
  const [row] = await db
    .select({ workspace: schema.workspaces, role: schema.workspace_members.role })
    .from(schema.workspaces)
    .innerJoin(
      schema.workspace_members,
      and(eq(schema.workspace_members.workspaceId, schema.workspaces.id), eq(schema.workspace_members.userId, user_id)),
    )
    .where(where)
    .limit(1);
  return row;
}

/**
 * Throws 404 for non-members (named after the resource being looked up, so its
 * existence is not leaked) and 403 when the role is too low.
 */
export function check_role<T extends { role: WorkspaceRole | null }>(
  access: T | undefined,
  min_role: WorkspaceRole,
  what: string,
): T & { role: WorkspaceRole } {
  if (!access || !access.role) throw not_found(what);
  if (!has_role(access.role, min_role)) throw forbidden();
  return access as T & { role: WorkspaceRole };
}

/** Loads a workspace by slug and checks the user's role in it. */
export async function require_workspace_role(user_id: string, workspace_slug: string, min_role: WorkspaceRole) {
  return check_role(await load_access(user_id, eq(schema.workspaces.slug, workspace_slug)), min_role, "Workspace");
}

/** Same as requireWorkspaceRole, by workspace id; `what` names the resource in the 404. */
export async function require_workspace_role_by_id(
  user_id: string,
  workspace_id: string,
  min_role: WorkspaceRole,
  what = "Workspace",
) {
  return check_role(await load_access(user_id, eq(schema.workspaces.id, workspace_id)), min_role, what);
}

/** The user's role in a workspace, or null when not a member. Never throws. */
export async function get_workspace_role(user_id: string | undefined, workspace_id: string): Promise<WorkspaceRole | null> {
  if (!user_id) return null;
  return (await load_access(user_id, eq(schema.workspaces.id, workspace_id)))?.role ?? null;
}

/** Workspaces the user belongs to, with their role (used by /me and /workspaces). */
export function list_user_workspaces(user_id: string): Promise<WorkspaceSummary[]> {
  return db
    .select({
      id: schema.workspaces.id,
      name: schema.workspaces.name,
      slug: schema.workspaces.slug,
      role: schema.workspace_members.role,
    })
    .from(schema.workspace_members)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.workspace_members.workspaceId))
    .where(eq(schema.workspace_members.userId, user_id))
    .orderBy(asc(schema.workspaces.name));
}
