import { and, count, eq, isNotNull, isNull, max } from "drizzle-orm";
import { db, schema } from "@/db/client";
import { createFolderBody, updateFolderBody } from "@/types/api";
import { buildFolderTree, isSelfOrDescendant } from "@/utils/folderTree";
import { requireWorkspaceRole } from "../_lib/auth";
import { assertFolderInWorkspace, requireFolder } from "../_lib/folders";
import { badRequest, conflict, created, json, noContent, parseBody } from "../_lib/http";
import type { AuthedContext } from "../_lib/router";

const flatFolders = (workspaceId: string) =>
  db
    .select({
      id: schema.folders.id,
      name: schema.folders.name,
      parentId: schema.folders.parentId,
      position: schema.folders.position,
    })
    .from(schema.folders)
    .where(eq(schema.folders.workspaceId, workspaceId));

/** GET /workspaces/:ws/folders — Full folder tree with publication counts. */
export async function tree({ user, params }: AuthedContext): Promise<Response> {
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

/** POST /workspaces/:ws/folders — Create a folder, optionally inside a parent (editor+). */
export async function create({ req, user, params }: AuthedContext): Promise<Response> {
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

/** PATCH /folders/:id — Rename, move or reorder a folder (editor+). */
export async function update({ req, user, params }: AuthedContext): Promise<Response> {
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

/** DELETE /folders/:id — Delete a folder (editor+). Must have no subfolders or publications. */
export async function remove({ user, params }: AuthedContext): Promise<Response> {
  const { folder } = await requireFolder(user.id, params.id, "editor");

  const [[{ children }], [{ pubs }]] = await Promise.all([
    db.select({ children: count() }).from(schema.folders).where(eq(schema.folders.parentId, folder.id)),
    db.select({ pubs: count() }).from(schema.publications).where(eq(schema.publications.folderId, folder.id)),
  ]);
  if (children > 0 || pubs > 0) {
    throw conflict("Move or delete what is inside this folder first", { subfolders: children, publications: pubs });
  }

  await db.delete(schema.folders).where(eq(schema.folders.id, folder.id));
  return noContent();
}
