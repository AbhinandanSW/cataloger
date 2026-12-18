import { db, schema } from "@/server/db/client";
import type { WorkspaceRole } from "@/types/enums";
import { and, eq } from "drizzle-orm";
import { require_workspace_role_by_id } from "@/server/auth/session";
import { bad_request, not_found } from "@/server/http/responses";

/** Loads a folder and checks the caller's role in its workspace (404 "Folder" for non-members). */
export async function require_folder(user_id: string, id: string, min_role: WorkspaceRole) {
  const [folder] = await db.select().from(schema.folders).where(eq(schema.folders.id, id));
  if (!folder) throw not_found("Folder");
  const access = await require_workspace_role_by_id(user_id, folder.workspaceId, min_role, "Folder");
  return { folder, ...access };
}

/** Throws 400 unless the folder exists in this workspace (used for parent / target folder ids). */
export async function assert_folder_in_workspace(folder_id: string, workspace_id: string) {
  const [f] = await db
    .select({ id: schema.folders.id })
    .from(schema.folders)
    .where(and(eq(schema.folders.id, folder_id), eq(schema.folders.workspaceId, workspace_id)));
  if (!f) throw bad_request("Folder not found in this workspace");
}


export const flat_folders = (workspace_id: string) =>
  db
    .select({
      id: schema.folders.id,
      name: schema.folders.name,
      parentId: schema.folders.parentId,
      position: schema.folders.position,
    })
    .from(schema.folders)
    .where(eq(schema.folders.workspaceId, workspace_id));
