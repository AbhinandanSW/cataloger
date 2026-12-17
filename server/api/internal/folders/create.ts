import { db, schema } from "@/server/db/client";
import { createFolderBody } from "@/types/api";
import { and, eq, isNull, max } from "drizzle-orm";
import { requireWorkspaceRole } from "@/server/auth/session";
import { created, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { assertFolderInWorkspace } from "@/server/services/folders";

/** POST /workspaces/:ws/folders — Create a folder, optionally inside a parent (editor+). */
export async function create_folder({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "editor");
  const body = await parseBody(req, createFolderBody);
  const parentId = body.parentId ?? null;
  if (parentId) await assertFolderInWorkspace(parentId, workspace.id);

  const [{ last }] = await db
    .select({ last: max(schema.folders.position) })
    .from(schema.folders)
    .where(
      and(
        eq(schema.folders.workspaceId, workspace.id),
        parentId ? eq(schema.folders.parentId, parentId) : isNull(schema.folders.parentId),
      ),
    );

  const [folder] = await db
    .insert(schema.folders)
    .values({ workspaceId: workspace.id, parentId, name: body.name, position: (last ?? -1) + 1 })
    .returning();
  return created(folder);
}
