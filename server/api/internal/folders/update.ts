import { db, schema } from "@/server/db/client";
import { flat_folders } from "@/server/services/folders";
import { update_folder_body } from "@/types/api";
import { is_self_or_descendant } from "@/common/folder_tree";
import { eq } from "drizzle-orm";
import { bad_request, json, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { assert_folder_in_workspace, require_folder } from "@/server/services/folders";

/** PATCH /folders/:id — Rename, move or reorder a folder (editor+). */
export async function update_folder({ req, user, params }: AuthedContext): Promise<Response> {
  const { folder } = await require_folder(user.id, params.id, "editor");
  const body = await parse_body(req, update_folder_body);

  if (body.parentId) {
    await assert_folder_in_workspace(body.parentId, folder.workspaceId);
    const rows = await flat_folders(folder.workspaceId);
    if (is_self_or_descendant(rows, folder.id, body.parentId)) {
      throw bad_request("A folder cannot be moved into itself or one of its subfolders");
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
