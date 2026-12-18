import { db, schema } from "@/server/db/client";
import { count, eq } from "drizzle-orm";
import { conflict, no_content } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_folder } from "@/server/services/folders";

/** DELETE /folders/:id — Delete a folder (editor+). Must have no subfolders or publications. */
export async function delete_folder({ user, params }: AuthedContext): Promise<Response> {
  const { folder } = await require_folder(user.id, params.id, "editor");

  const [[{ children }], [{ pubs }]] = await Promise.all([
    db.select({ children: count() }).from(schema.folders).where(eq(schema.folders.parentId, folder.id)),
    db.select({ pubs: count() }).from(schema.publications).where(eq(schema.publications.folderId, folder.id)),
  ]);
  if (children > 0 || pubs > 0) {
    throw conflict("Move or delete what is inside this folder first", { subfolders: children, publications: pubs });
  }

  await db.delete(schema.folders).where(eq(schema.folders.id, folder.id));
  return no_content();
}
