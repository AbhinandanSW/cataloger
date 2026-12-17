import { atomic, db, schema } from "@/server/db/client";
import { pageRefStatements } from "@/server/services/product_refs";
import { p, takenSlugs } from "@/server/services/publications";
import { copyFile } from "@/server/services/storage";
import {
    duplicatePublicationBody,
} from "@/types/api";
import type { PageImageKeys } from "@/types/settings";
import { uniqueSlug } from "@/common/slug";
import { and, eq, gt, type SQLWrapper } from "drizzle-orm";
import { conflict, created, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { assertFolderInWorkspace } from "@/server/services/folders";
import { requireRoom } from "@/server/services/plan";
import { requirePublication, toSummary } from "@/server/services/publications";

/**
 * POST /publications/:id/duplicate — Copy with all pages, hotspots and contents, as a new draft.
 * Files are copied so either publication can be deleted on its own.
 */
export async function duplicate_publication({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const body = await parseBody(req, duplicatePublicationBody);
  if (pub.processingStatus !== "ready") throw conflict("Wait until the PDF has finished converting.");
  const folderId = body.folderId === undefined ? pub.folderId : body.folderId;
  if (folderId) await assertFolderInWorkspace(folderId, workspace.id);

  const id = crypto.randomUUID();
  const name = body.name ?? `${pub.name} (copy)`;
  const slug = await uniqueSlug(name, takenSlugs(workspace.id));
  const newKey = (key: string) => key.replace(`/${pub.id}/`, `/${id}/`);

  const [sources, pageRows] = await Promise.all([
    db.select().from(schema.publicationSources).where(eq(schema.publicationSources.publicationId, pub.id)),
    db
      .select()
      .from(schema.publicationPages)
      .where(and(eq(schema.publicationPages.publicationId, pub.id), gt(schema.publicationPages.pageNumber, 0))),
  ]);
  await requireRoom(workspace, "storageMb", sources.reduce((n, s) => n + s.fileSize, 0)); // the copy has its own files
  const sourceIds = new Map(sources.map((s) => [s.id, crypto.randomUUID()]));
  const copyKeys = (k: PageImageKeys): PageImageKeys => ({ thumb: newKey(k.thumb), md: newKey(k.md), lg: newKey(k.lg), xl: newKey(k.xl) });

  // Files first (16 at a time); the rows are then written in one transaction.
  const copies: [string, string][] = sources.map((s) => [s.fileKey, newKey(s.fileKey)]);
  for (const pg of pageRows) if (pg.imageKeys) for (const k of Object.values(pg.imageKeys)) copies.push([k, newKey(k)]);
  for (let i = 0; i < copies.length; i += 16) {
    await Promise.all(copies.slice(i, i + 16).map(([from, to]) => copyFile(from, to)));
  }

  const statements: SQLWrapper[] = [
    db.insert(p).values({
      id,
      workspaceId: workspace.id,
      folderId,
      createdBy: user.id,
      name,
      slug,
      layout: pub.layout,
      processingStatus: "ready",
      processingProgress: pub.pageCount,
      pageCount: pub.pageCount,
      currentSourceId: pub.currentSourceId ? (sourceIds.get(pub.currentSourceId) ?? null) : null,
      settings: pub.settings,
      toc: pub.toc,
      passwordHash: pub.passwordHash,
    }),
  ];
  if (sources.length) {
    statements.push(
      db.insert(schema.publicationSources).values(
        sources.map((s) => ({ ...s, id: sourceIds.get(s.id)!, publicationId: id, fileKey: newKey(s.fileKey), uploadedBy: user.id, createdAt: new Date() })),
      ),
    );
  }
  for (let i = 0; i < pageRows.length; i += 100) {
    statements.push(
      db.insert(schema.publicationPages).values(
        pageRows.slice(i, i + 100).map((pg) => ({
          ...pg,
          id: crypto.randomUUID(),
          publicationId: id,
          sourceId: pg.sourceId ? (sourceIds.get(pg.sourceId) ?? null) : null,
          imageKeys: pg.imageKeys ? copyKeys(pg.imageKeys) : null,
          overlaysVersion: 0,
          updatedBy: user.id,
          updatedAt: new Date(),
        })),
      ),
    );
  }
  for (const pg of pageRows) statements.push(...pageRefStatements(id, pg.pageNumber, pg.overlays).slice(1)); // nothing to delete yet
  await atomic(statements);

  const [copy] = await db.select().from(p).where(eq(p.id, id));
  const cover = pageRows.find((pg) => pg.pageNumber === 1);
  return created(toSummary(copy, cover?.imageKeys ? copyKeys(cover.imageKeys) : null));
}
