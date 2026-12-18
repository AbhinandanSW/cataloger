import { db, schema } from "@/server/db/client";
import { get_file } from "@/server/services/storage";
import type { TocEntry } from "@/types/overlay";
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_publication } from "@/server/services/publications";

/**
 * GET /publications/:id/outline — The PDF's own bookmarks as table of contents entries
 * (not saved; the contents editor offers them as a starting point).
 */
export async function get_outline({ user, params }: AuthedContext): Promise<Response> {
  const { pub } = await require_publication(user.id, params.id, "viewer");
  const rows = await db
    .select({
      pageNumber: schema.publication_pages.pageNumber,
      sourceId: schema.publication_pages.sourceId,
      sourcePage: schema.publication_pages.sourcePage,
    })
    .from(schema.publication_pages)
    .where(and(eq(schema.publication_pages.publicationId, pub.id), gt(schema.publication_pages.pageNumber, 0)))
    .orderBy(asc(schema.publication_pages.pageNumber));
  // First output page of each (source, PDF page); spreads split into two pages map to the left one.
  const page_of = new Map<string, number>();
  for (const r of rows) {
    const key = `${r.sourceId}:${r.sourcePage}`;
    if (!page_of.has(key)) page_of.set(key, r.pageNumber);
  }
  const source_ids = [...new Set(rows.flatMap((r) => (r.sourceId ? [r.sourceId] : [])))];
  if (source_ids.length === 0) return json([]);
  const sources = await db
    .select({ id: schema.publication_sources.id, fileKey: schema.publication_sources.fileKey })
    .from(schema.publication_sources)
    .where(inArray(schema.publication_sources.id, source_ids));

  type Item = { title?: string; page?: number; down?: Item[] };
  const entries: TocEntry[] = [];
  const mupdf = await import("mupdf");
  for (const s of sources) {
    const doc = mupdf.Document.openDocument(await get_file(s.fileKey), "application/pdf");
    try {
      const walk = (items: Item[], level: number) => {
        for (const item of items) {
          const page = item.page != null ? page_of.get(`${s.id}:${item.page}`) : undefined;
          const title = item.title?.trim();
          if (page && title) entries.push({ id: crypto.randomUUID().slice(0, 8), title: title.slice(0, 200), page, level: Math.min(level, 2) });
          if (item.down) walk(item.down, level + 1);
        }
      };
      walk((doc.loadOutline() ?? []) as Item[], 0);
    } catch {
      // A broken outline is not worth failing for.
    } finally {
      doc.destroy();
    }
  }
  entries.sort((a, b) => a.page - b.page);
  return json(entries.slice(0, 500));
}
