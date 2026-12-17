import { db, schema } from "@/server/db/client";
import { getFile } from "@/server/services/storage";
import type { TocEntry } from "@/types/overlay";
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requirePublication } from "@/server/services/publications";

/**
 * GET /publications/:id/outline — The PDF's own bookmarks as table of contents entries
 * (not saved; the contents editor offers them as a starting point).
 */
export async function get_outline({ user, params }: AuthedContext): Promise<Response> {
  const { pub } = await requirePublication(user.id, params.id, "viewer");
  const rows = await db
    .select({
      pageNumber: schema.publicationPages.pageNumber,
      sourceId: schema.publicationPages.sourceId,
      sourcePage: schema.publicationPages.sourcePage,
    })
    .from(schema.publicationPages)
    .where(and(eq(schema.publicationPages.publicationId, pub.id), gt(schema.publicationPages.pageNumber, 0)))
    .orderBy(asc(schema.publicationPages.pageNumber));
  // First output page of each (source, PDF page); spreads split into two pages map to the left one.
  const pageOf = new Map<string, number>();
  for (const r of rows) {
    const key = `${r.sourceId}:${r.sourcePage}`;
    if (!pageOf.has(key)) pageOf.set(key, r.pageNumber);
  }
  const sourceIds = [...new Set(rows.flatMap((r) => (r.sourceId ? [r.sourceId] : [])))];
  if (sourceIds.length === 0) return json([]);
  const sources = await db
    .select({ id: schema.publicationSources.id, fileKey: schema.publicationSources.fileKey })
    .from(schema.publicationSources)
    .where(inArray(schema.publicationSources.id, sourceIds));

  type Item = { title?: string; page?: number; down?: Item[] };
  const entries: TocEntry[] = [];
  const mupdf = await import("mupdf");
  for (const s of sources) {
    const doc = mupdf.Document.openDocument(await getFile(s.fileKey), "application/pdf");
    try {
      const walk = (items: Item[], level: number) => {
        for (const item of items) {
          const page = item.page != null ? pageOf.get(`${s.id}:${item.page}`) : undefined;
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
