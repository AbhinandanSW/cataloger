import { db, schema } from "@/server/db/client";
import { create_folder_body } from "@/types/api";
import { and, eq, isNull, max } from "drizzle-orm";
import { require_workspace_role } from "@/server/auth/session";
import { created, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { assert_folder_in_workspace } from "@/server/services/folders";

/** POST /workspaces/:ws/folders — Create a folder, optionally inside a parent (editor+). */
export async function create_folder({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "editor");
  const body = await parse_body(req, create_folder_body);
  const parent_id = body.parentId ?? null;
  if (parent_id) await assert_folder_in_workspace(parent_id, workspace.id);

  const [{ last }] = await db
    .select({ last: max(schema.folders.position) })
    .from(schema.folders)
    .where(
      and(
        eq(schema.folders.workspaceId, workspace.id),
        parent_id ? eq(schema.folders.parentId, parent_id) : isNull(schema.folders.parentId),
      ),
    );

  const [folder] = await db
    .insert(schema.folders)
    .values({ workspaceId: workspace.id, parentId: parent_id, name: body.name, position: (last ?? -1) + 1 })
    .returning();
  return created(folder);
}
