import { db, schema } from "@/server/db/client";
import { flatFolders } from "@/server/services/folders";
import { buildFolderTree } from "@/common/folder_tree";
import { and, count, eq, isNotNull } from "drizzle-orm";
import { requireWorkspaceRole } from "@/server/auth/session";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /workspaces/:ws/folders — Full folder tree with publication counts. */
export async function get_folder_tree({ user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "viewer");
  const [rows, counts] = await Promise.all([
    flatFolders(workspace.id),
    db
      .select({ folderId: schema.publications.folderId, n: count() })
      .from(schema.publications)
      .where(and(eq(schema.publications.workspaceId, workspace.id), isNotNull(schema.publications.folderId)))
      .groupBy(schema.publications.folderId),
  ]);
  const countMap = Object.fromEntries(counts.map((c) => [c.folderId as string, c.n]));
  return json(buildFolderTree(rows, countMap));
}
