import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db/client";
import { detectHotspotsBody, importOverlaysBody, reorderPagesBody, saveOverlaysBody, type EditorPage, type JobResponse } from "@/types/api";
import type { PageOverlays, TocEntry } from "@/types/overlay";
import { applyPageOrder } from "@/server/services/pageOrder";
import { getFile } from "@/server/services/storage";
import { enqueueJob } from "@/server/services/jobs";
import { replacePageRefs } from "@/server/services/productRefs";
import { badRequest, conflict, json, notFound, parseBody, parseParams } from "../_lib/http";
import { imageUrls, loadDraftPages, requirePublication } from "../_lib/publications";

const pageParams = z.object({ n: z.coerce.number().int().min(1) });
import { allowedDetectOptions, hasFeature, requireFeature } from "../_lib/plan";
import type { AuthedContext } from "../_lib/router";

/** GET /publications/:id/pages — All pages with image URLs and draft overlays. */
export async function list({ user, params }: AuthedContext): Promise<Response> {
  const { pub } = await requirePublication(user.id, params.id, "viewer");
  const rows = await loadDraftPages(pub.id);
  const pages: EditorPage[] = rows.map((r) => ({
    id: r.id,
    pageNumber: r.pageNumber,
    width: r.width,
    height: r.height,
    images: imageUrls(r.imageKeys),
    overlays: r.overlays,
    overlaysVersion: r.overlaysVersion,
  }));
  return json(pages);
}

/**
 * PUT /publications/:id/pages/:n/overlays — Autosave one page's overlays.
 * Optimistic concurrency: `version` must equal the stored overlays_version, otherwise
 * 409 with the current overlays so the editor can reload that page instead of overwriting.
 */
export async function saveOverlays({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const { n: pageNumber } = parseParams(params, pageParams);
  const body = await parseBody(req, saveOverlaysBody);
  if (!hasFeature(workspace, "products") && body.overlays.items.some((h) => h.action.type === "product")) {
    requireFeature(workspace, "products"); // throws with the plan's message
  }

  const ids = new Set<string>();
  for (const h of body.overlays.items) {
    if (ids.has(h.id)) throw badRequest(`Duplicate hotspot id "${h.id}"`);
    ids.add(h.id);
    if (h.action.type === "page" && h.action.page > pub.pageCount) {
      throw badRequest(`Hotspot "${h.label ?? h.id}" jumps to page ${h.action.page}, but there are ${pub.pageCount} pages`);
    }
  }

  const [page] = await db
    .select({
      id: schema.publicationPages.id,
      overlays: schema.publicationPages.overlays,
      overlaysVersion: schema.publicationPages.overlaysVersion,
    })
    .from(schema.publicationPages)
    .where(and(eq(schema.publicationPages.publicationId, pub.id), eq(schema.publicationPages.pageNumber, pageNumber)));
  if (!page) throw notFound("Page");
  if (page.overlaysVersion !== body.version) {
    throw conflict("This page was changed somewhere else. Reload it to see the latest hotspots.", {
      overlays: page.overlays,
      version: page.overlaysVersion,
    });
  }

  const nextVersion = page.overlaysVersion + 1;
  const saved = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(schema.publicationPages)
      .set({ overlays: body.overlays, overlaysVersion: nextVersion, updatedBy: user.id })
      .where(and(eq(schema.publicationPages.id, page.id), eq(schema.publicationPages.overlaysVersion, body.version)))
      .returning({ id: schema.publicationPages.id });
    if (!row) return false; // saved somewhere else between our read and this write
    await tx
      .update(schema.publications)
      .set({ draftVersion: sql`${schema.publications.draftVersion} + 1` })
      .where(eq(schema.publications.id, pub.id));
    await replacePageRefs(tx, pub.id, pageNumber, body.overlays);
    return true;
  });
  if (!saved) throw conflict("This page was changed somewhere else. Reload it to see the latest hotspots.");

  return json({ pageNumber, overlaysVersion: nextVersion });
}

/**
 * POST /publications/:id/pages/reorder — New page order as page ids; pages left out are deleted.
 * Page jumps, the table of contents and product refs follow their pages. Returns the pages.
 */
export async function reorder({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub } = await requirePublication(user.id, params.id, "editor");
  const body = await parseBody(req, reorderPagesBody);
  if (pub.processingStatus !== "ready") throw conflict("Wait until the PDF has finished converting.");
  const current = await loadDraftPages(pub.id);
  const known = new Set(current.map((r) => r.id));
  if (new Set(body.order).size !== body.order.length) throw badRequest("A page appears twice in the new order");
  if (body.order.some((id) => !known.has(id))) {
    throw conflict("The pages changed somewhere else. Reload to see the latest pages.");
  }
  await applyPageOrder(pub.id, body.order);
  return list({ user, params } as AuthedContext);
}

/**
 * POST /publications/:id/overlays/import — Copy hotspots from another publication in the same
 * workspace onto the same page numbers. mode "append" keeps this publication's hotspots,
 * "replace" swaps them.
 */
export async function importOverlays({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub } = await requirePublication(user.id, params.id, "editor");
  const body = await parseBody(req, importOverlaysBody);
  const { pub: from } = await requirePublication(user.id, body.fromPublicationId, "viewer");
  if (from.workspaceId !== pub.workspaceId) throw notFound("Publication");
  if (from.id === pub.id) throw badRequest("Pick another publication");

  const [target, source] = await Promise.all([loadDraftPages(pub.id), loadDraftPages(from.id)]);
  const sourceByNumber = new Map(source.map((r) => [r.pageNumber, r.overlays]));
  const changes: { id: string; pageNumber: number; version: number; overlays: PageOverlays }[] = [];
  let copied = 0;
  for (const page of target) {
    const incoming = sourceByNumber.get(page.pageNumber);
    if (!incoming?.items.length) continue;
    const base = body.mode === "replace" ? [] : page.overlays.items;
    const ids = new Set(base.map((h) => h.id));
    const items = [
      ...base,
      ...incoming.items
        .filter((h) => h.action.type !== "page" || h.action.page <= target.length)
        .map((h) => ({ ...h, id: ids.has(h.id) ? `${h.id}_${crypto.randomUUID().slice(0, 6)}` : h.id })),
    ];
    copied += items.length - base.length;
    const overlays = { schemaVersion: 1 as const, items };
    changes.push({ id: page.id, pageNumber: page.pageNumber, version: page.overlaysVersion + 1, overlays });
  }
  if (changes.length) {
    await db.transaction(async (tx) => {
      for (const c of changes) {
        await tx
          .update(schema.publicationPages)
          .set({ overlays: c.overlays, overlaysVersion: c.version, updatedBy: user.id })
          .where(eq(schema.publicationPages.id, c.id));
        await replacePageRefs(tx, pub.id, c.pageNumber, c.overlays);
      }
      await tx
        .update(schema.publications)
        .set({ draftVersion: sql`${schema.publications.draftVersion} + 1` })
        .where(eq(schema.publications.id, pub.id));
    });
  }
  return json({ copied });
}

/**
 * POST /publications/:id/hotspots/detect — Auto-hotspotting: queue a job that adds link and
 * product hotspots found in the PDF (links, printed URLs, product feed matches). Returns the job.
 */
export async function detectHotspots({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const body = await parseBody(req, detectHotspotsBody);
  if (pub.processingStatus !== "ready") throw conflict("Wait until the PDF has finished converting.");
  requireFeature(workspace, "autoHotspots");
  const options = allowedDetectOptions(workspace, body)!;
  if (!options.links && !options.urls && !options.products) throw badRequest("Pick at least one thing to detect.");
  const job = await enqueueJob("hotspots.detect", { publicationId: pub.id, options }, { maxAttempts: 1 });
  return json(toJob(job), { status: 202 });
}

/** GET /publications/:id/jobs/:jobId — Status and result of a job started for this publication. */
export async function job({ user, params }: AuthedContext): Promise<Response> {
  const { pub } = await requirePublication(user.id, params.id, "viewer");
  const [row] = await db
    .select()
    .from(schema.jobs)
    .where(and(eq(schema.jobs.id, params.jobId), sql`${schema.jobs.payload}->>'publicationId' = ${pub.id}`));
  if (!row) throw notFound("Job");
  return json(toJob(row));
}

function toJob(row: typeof schema.jobs.$inferSelect): JobResponse {
  // A failed attempt that will be retried still counts as running for the caller.
  return { id: row.id, type: row.type, status: row.status, error: row.status === "failed" ? row.lastError : null, result: row.result ?? null };
}

/**
 * GET /publications/:id/outline — The PDF's own bookmarks as table of contents entries
 * (not saved; the contents editor offers them as a starting point).
 */
export async function outline({ user, params }: AuthedContext): Promise<Response> {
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
