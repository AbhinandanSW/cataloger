import { db, schema } from "@/server/db/client";
import type { WorkspaceRole } from "@/types/enums";
import { and, eq } from "drizzle-orm";
import { requireWorkspaceRoleById } from "@/server/auth/session";
import { badRequest, notFound } from "@/server/http/responses";

/** Loads a folder and checks the caller's role in its workspace (404 "Folder" for non-members). */
export async function requireFolder(userId: string, id: string, minRole: WorkspaceRole) {
  const [folder] = await db.select().from(schema.folders).where(eq(schema.folders.id, id));
  if (!folder) throw notFound("Folder");
  const access = await requireWorkspaceRoleById(userId, folder.workspaceId, minRole, "Folder");
  return { folder, ...access };
}

/** Throws 400 unless the folder exists in this workspace (used for parent / target folder ids). */
export async function assertFolderInWorkspace(folderId: string, workspaceId: string) {
  const [f] = await db
    .select({ id: schema.folders.id })
    .from(schema.folders)
    .where(and(eq(schema.folders.id, folderId), eq(schema.folders.workspaceId, workspaceId)));
  if (!f) throw badRequest("Folder not found in this workspace");
}


export const flatFolders = (workspaceId: string) =>
  db
    .select({
      id: schema.folders.id,
      name: schema.folders.name,
      parentId: schema.folders.parentId,
      position: schema.folders.position,
    })
    .from(schema.folders)
    .where(eq(schema.folders.workspaceId, workspaceId));
