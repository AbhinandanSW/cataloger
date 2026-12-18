import { atomic, db, schema } from "@/server/db/client";
import { page_ref_statements } from "@/server/services/product_refs";
import { p, taken_slugs } from "@/server/services/publications";
import { copy_file } from "@/server/services/storage";
import {
    duplicate_publication_body,
} from "@/types/api";
import type { PageImageKeys } from "@/types/settings";
import { unique_slug } from "@/common/slug";
import { and, eq, gt, type SQLWrapper } from "drizzle-orm";
import { conflict, created, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { assert_folder_in_workspace } from "@/server/services/folders";
import { require_room } from "@/server/services/plan";
import { require_publication, to_summary } from "@/server/services/publications";

/**
 * POST /publications/:id/duplicate — Copy with all pages, hotspots and contents, as a new draft.
 * Files are copied so either publication can be deleted on its own.
 */
export async function duplicate_publication({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await require_publication(user.id, params.id, "editor");
  const body = await parse_body(req, duplicate_publication_body);
  if (pub.processingStatus !== "ready") throw conflict("Wait until the PDF has finished converting.");
  const folder_id = body.folderId === undefined ? pub.folderId : body.folderId;
  if (folder_id) await assert_folder_in_workspace(folder_id, workspace.id);

  const id = crypto.randomUUID();
  const name = body.name ?? `${pub.name} (copy)`;
  const slug = await unique_slug(name, taken_slugs(workspace.id));
  const new_key = (key: string) => key.replace(`/${pub.id}/`, `/${id}/`);

  const [sources, page_rows] = await Promise.all([
    db.select().from(schema.publication_sources).where(eq(schema.publication_sources.publicationId, pub.id)),
    db
      .select()
      .from(schema.publication_pages)
      .where(and(eq(schema.publication_pages.publicationId, pub.id), gt(schema.publication_pages.pageNumber, 0))),
  ]);
  await require_room(workspace, "storageMb", sources.reduce((n, s) => n + s.fileSize, 0)); // the copy has its own files
  const source_ids = new Map(sources.map((s) => [s.id, crypto.randomUUID()]));
  const copy_keys = (k: PageImageKeys): PageImageKeys => ({ thumb: new_key(k.thumb), md: new_key(k.md), lg: new_key(k.lg), xl: new_key(k.xl) });

  // Files first (16 at a time); the rows are then written in one transaction.
  const copies: [string, string][] = sources.map((s) => [s.fileKey, new_key(s.fileKey)]);
  for (const pg of page_rows) if (pg.imageKeys) for (const k of Object.values(pg.imageKeys)) copies.push([k, new_key(k)]);
  for (let i = 0; i < copies.length; i += 16) {
    await Promise.all(copies.slice(i, i + 16).map(([from, to]) => copy_file(from, to)));
  }

  const statements: SQLWrapper[] = [
    db.insert(p).values({
      id,
      workspaceId: workspace.id,
      folderId: folder_id,
      createdBy: user.id,
      name,
      slug,
      layout: pub.layout,
      processingStatus: "ready",
      processingProgress: pub.pageCount,
      pageCount: pub.pageCount,
      currentSourceId: pub.currentSourceId ? (source_ids.get(pub.currentSourceId) ?? null) : null,
      settings: pub.settings,
      toc: pub.toc,
      passwordHash: pub.passwordHash,
    }),
  ];
  if (sources.length) {
    statements.push(
      db.insert(schema.publication_sources).values(
        sources.map((s) => ({ ...s, id: source_ids.get(s.id)!, publicationId: id, fileKey: new_key(s.fileKey), uploadedBy: user.id, createdAt: new Date() })),
      ),
    );
  }
  for (let i = 0; i < page_rows.length; i += 100) {
    statements.push(
      db.insert(schema.publication_pages).values(
        page_rows.slice(i, i + 100).map((pg) => ({
          ...pg,
          id: crypto.randomUUID(),
          publicationId: id,
          sourceId: pg.sourceId ? (source_ids.get(pg.sourceId) ?? null) : null,
          imageKeys: pg.imageKeys ? copy_keys(pg.imageKeys) : null,
          overlaysVersion: 0,
          updatedBy: user.id,
          updatedAt: new Date(),
        })),
      ),
    );
  }
  for (const pg of page_rows) statements.push(...page_ref_statements(id, pg.pageNumber, pg.overlays).slice(1)); // nothing to delete yet
  await atomic(statements);

  const [copy] = await db.select().from(p).where(eq(p.id, id));
  const cover = page_rows.find((pg) => pg.pageNumber === 1);
  return created(to_summary(copy, cover?.imageKeys ? copy_keys(cover.imageKeys) : null));
}
