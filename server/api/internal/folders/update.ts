import { db, schema } from "@/server/db/client";
import { flatFolders } from "@/server/services/folders";
import { updateFolderBody } from "@/types/api";
import { isSelfOrDescendant } from "@/common/folder_tree";
import { eq } from "drizzle-orm";
import { badRequest, json, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { assertFolderInWorkspace, requireFolder } from "@/server/services/folders";

/** PATCH /folders/:id — Rename, move or reorder a folder (editor+). */
export async function update_folder({ req, user, params }: AuthedContext): Promise<Response> {
  const { folder } = await requireFolder(user.id, params.id, "editor");
  const body = await parseBody(req, updateFolderBody);

  if (body.parentId) {
    await assertFolderInWorkspace(body.parentId, folder.workspaceId);
    const rows = await flatFolders(folder.workspaceId);
    if (isSelfOrDescendant(rows, folder.id, body.parentId)) {
      throw badRequest("A folder cannot be moved into itself or one of its subfolders");
    }
  }

  if (Object.values(body).every((v) => v === undefined)) return json(folder);
  const [updated] = await db
    .update(schema.folders)
    .set(body) // drizzle skips undefined fields
    .where(eq(schema.folders.id, folder.id))
    .returning();
  return json(updated);
}
