import { and, eq } from "drizzle-orm";
import { get_workspace_role } from "@/server/auth/session";
import { is_unlocked, password_required } from "@/server/auth/viewer_access";
import { db, schema } from "@/server/db/client";
import { not_found } from "@/server/http/responses";
import { is_public_status } from "@/types/enums";
import type { Publication } from "@/types/models";
import type { ViewerSettings } from "@/types/settings";
import { load_snapshot, type Snapshot } from "./snapshots";

export const is_public = (p: Pick<Publication, "status" | "publishedSnapshotId">) => is_public_status(p.status) && !!p.publishedSnapshotId;

export async function find_publication(ws_slug: string, slug: string) {
  const [row] = await db
    .select({ pub: schema.publications, workspace: schema.workspaces })
    .from(schema.publications)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.publications.workspaceId))
    .where(and(eq(schema.workspaces.slug, ws_slug), eq(schema.publications.slug, slug)));
  return row;
}

export type Source = { kind: "draft" } | { kind: "snapshot"; snapshot: Snapshot };

/**
 * Which pages a request may see: the published snapshot, or (team members only) the draft.
 * Draft and archived publications are 404 for everyone else; password-protected ones
 * need the unlock cookie.
 */
export async function viewer_source(req: Request, params: Record<string, string>, preview: boolean, user_id: string | undefined) {
  const row = await find_publication(params.ws, params.slug);
  if (!row) throw not_found("Publication");
  const { pub, workspace } = row;
  const member = (await get_workspace_role(user_id, workspace.id)) !== null;
  // Team members never need the password; readers need an unlock cookie.
  if (!member && is_public(pub) && !is_unlocked(req, pub)) throw password_required(pub, workspace.name);

  let source: Source;
  if (preview && member) source = { kind: "draft" };
  else if (pub.publishedSnapshotId && (is_public(pub) || member)) {
    const snapshot = await load_snapshot(pub.publishedSnapshotId);
    if (!snapshot) throw not_found("Publication");
    source = { kind: "snapshot", snapshot };
  } else if (member) source = { kind: "draft" }; // members can look at a never-published draft
  else throw not_found("Publication");
  return { pub, workspace, member, source };
}

/**
 * A publication by id for the reader's side calls (products, orders, analytics): the team, or
 * anyone when it is public and, with a password, unlocked. Null otherwise.
 */
export async function readable_publication(req: Request, publication_id: string, user_id?: string) {
  const [row] = await db
    .select({ pub: schema.publications, workspace: schema.workspaces })
    .from(schema.publications)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.publications.workspaceId))
    .where(eq(schema.publications.id, publication_id));
  if (!row) return null;
  if (is_public(row.pub) && is_unlocked(req, row.pub)) return row;
  return (await get_workspace_role(user_id, row.workspace.id)) ? row : null;
}

/** The workspace's viewer settings with the publication's own on top. Custom code is the workspace's alone (admins set it). */
export function reader_settings(workspace: { settings: ViewerSettings }, pub: { settings: ViewerSettings }): ViewerSettings {
  return { ...workspace.settings, ...pub.settings, codeInjection: workspace.settings.codeInjection };
}
