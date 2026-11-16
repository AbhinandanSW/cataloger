import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { db, query, schema } from "@/db/client";
import type { TocEntry } from "@/types/overlay";
import { hasFeature } from "../_lib/plan";
import {
  resolveProductsBody,
  unlockBody,
  viewerEventsBody,
  viewerPagesQuery,
  type ArchiveResponse,
  type ProductCard,
  type ViewerManifest,
  type ViewerPage,
  type ViewerPageMeta,
  type ViewerPagesChunk,
} from "@/types/api";
import { fileUrl } from "@/server/services/storage";
import type { Publication } from "@/types/models";
import { isPublicStatus } from "@/types/enums";
import { getWorkspaceRole } from "../_lib/auth";
import { HttpError, containsText, json, noContent, notFound, parseBody, parseParams } from "../_lib/http";
import { draftViewerPages } from "../_lib/publications";
import type { HandlerContext } from "../_lib/router";
import { assetIdsIn, viewerAssets } from "../assets/handler";
import { checkUnlockRate, isUnlocked, passwordRequired, unlockCookie } from "../_lib/viewerAccess";
import { verifyPassword } from "@/server/services/password";

const isPublic = (p: Publication) => isPublicStatus(p.status) && !!p.publishedSnapshotId;

async function findPublication(wsSlug: string, slug: string) {
  const [row] = await db
    .select({ pub: schema.publications, workspace: schema.workspaces })
    .from(schema.publications)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.publications.workspaceId))
    .where(and(eq(schema.workspaces.slug, wsSlug), eq(schema.publications.slug, slug)));
  return row;
}

type Source = { kind: "draft" } | { kind: "snapshot"; snapshotId: string; version: number };

/**
 * Which pages a request may see: the published snapshot, or (team members only) the draft.
 * Draft and archived publications are 404 for everyone else; password-protected ones
 * need the unlock cookie.
 */
async function viewerSource(req: Request, params: Record<string, string>, preview: boolean, userId: string | undefined) {
  const row = await findPublication(params.ws, params.slug);
  if (!row) throw notFound("Publication");
  const { pub, workspace } = row;
  const member = (await getWorkspaceRole(userId, workspace.id)) !== null;
  // Team members never need the password; readers need an unlock cookie.
  if (!member && isPublic(pub) && !isUnlocked(req, pub)) throw passwordRequired(pub, workspace.name);

  let source: Source;
  if (preview && member) source = { kind: "draft" };
  else if (pub.publishedSnapshotId && (isPublic(pub) || member)) {
    const [snap] = await db
      .select({ id: schema.publicationSnapshots.id, version: schema.publicationSnapshots.version })
      .from(schema.publicationSnapshots)
      .where(eq(schema.publicationSnapshots.id, pub.publishedSnapshotId));
    if (!snap) throw notFound("Publication");
    source = { kind: "snapshot", snapshotId: snap.id, version: snap.version };
  } else if (member) source = { kind: "draft" }; // members can look at a never-published draft
  else throw notFound("Publication");
  return { pub, workspace, member, source };
}

// Snapshots hold every page in one JSON document; Postgres reads just the parts we need
// (jsonb), so a 1,000-page catalog is never parsed in JavaScript per request.
const snapshotMeta = (snapshotId: string) =>
  query<ViewerPageMeta>(
    db,
    sql`SELECT (p.ord - 1)::int + 1 AS "pageNumber", (p.page->>'width')::int AS width,
               (p.page->>'height')::int AS height, p.page#>>'{images,thumb}' AS thumb
          FROM publication_snapshots s, jsonb_array_elements(s.data->'pages') WITH ORDINALITY AS p(page, ord)
         WHERE s.id = ${snapshotId}
         ORDER BY p.ord`,
  );
const snapshotToc = async (snapshotId: string) =>
  (await query<{ toc: TocEntry[] | null }>(db, sql`SELECT data->'toc' AS toc FROM publication_snapshots WHERE id = ${snapshotId}`))[0]?.toc ?? [];
const snapshotChunk = async (snapshotId: string, from: number, count: number) =>
  (
    await query<{ page: ViewerPage }>(
      db,
      sql`SELECT p.page FROM publication_snapshots s, jsonb_array_elements(s.data->'pages') WITH ORDINALITY AS p(page, ord)
           WHERE s.id = ${snapshotId} AND p.ord >= ${from} AND p.ord < ${from + count}
           ORDER BY p.ord`,
    )
  ).map((r) => (typeof r.page === "string" ? (JSON.parse(r.page) as ViewerPage) : r.page));

/** Viewer settings without the parts the workspace's plan no longer includes. */
function readerSettings(workspace: Parameters<typeof hasFeature>[0], settings: ViewerManifest["settings"]): ViewerManifest["settings"] {
  const out = { ...settings };
  if (!hasFeature(workspace, "customCode")) delete out.codeInjection;
  if (!hasFeature(workspace, "googleAnalytics")) delete out.googleAnalyticsId;
  return out;
}

/**
 * GET /v/:ws/:slug/manifest — Everything except the page contents: publication, settings,
 * table of contents, and each page's size + thumbnail. Pages come from /pages in chunks.
 * `?preview=1` (team members) shows the current draft.
 */
export async function manifest({ req, params, query, user }: HandlerContext): Promise<Response> {
  const { pub, workspace, member, source } = await viewerSource(req, params, query.get("preview") === "1", user?.id);

  let pages: ViewerPageMeta[];
  let toc = pub.toc;
  if (source.kind === "snapshot") {
    pages = (await snapshotMeta(source.snapshotId)).map((p) => ({ ...p, thumb: p.thumb ?? "" }));
    toc = await snapshotToc(source.snapshotId);
  } else {
    const rows = await db
      .select({
        pageNumber: schema.publicationPages.pageNumber,
        width: schema.publicationPages.width,
        height: schema.publicationPages.height,
        imageKeys: schema.publicationPages.imageKeys,
      })
      .from(schema.publicationPages)
      .where(and(eq(schema.publicationPages.publicationId, pub.id), gt(schema.publicationPages.pageNumber, 0)))
      .orderBy(asc(schema.publicationPages.pageNumber));
    pages = rows.flatMap((r) => (r.imageKeys ? [{ pageNumber: r.pageNumber, width: r.width, height: r.height, thumb: fileUrl(r.imageKeys.thumb) }] : []));
  }

  const version = source.kind === "snapshot" ? source.version : null;
  const body: ViewerManifest = {
    publication: { id: pub.id, name: pub.name, slug: pub.slug, layout: pub.layout, pageCount: pages.length },
    workspace: { name: workspace.name, slug: workspace.slug },
    version,
    pages,
    toc,
    settings: readerSettings(workspace, { ...workspace.settings, ...pub.settings }),
  };
  return json(body, {
    headers: { "Cache-Control": version != null && !member && !pub.passwordHash ? "public, max-age=60" : "private, no-store" },
  });
}

/**
 * GET /v/:ws/:slug/pages?from=1&count=24 — Full pages (image URLs + hotspots) and the media
 * they use. Published chunks never change for a version (`&v=` is in the URL), so they cache
 * for a day; drafts are never cached.
 */
export async function pages({ req, params, query, user }: HandlerContext): Promise<Response> {
  const q = parseParams(Object.fromEntries(query), viewerPagesQuery);
  const { pub, workspace, member, source } = await viewerSource(req, params, q.preview === "1", user?.id);

  let list: ViewerPage[];
  if (source.kind === "snapshot") {
    list = await snapshotChunk(source.snapshotId, q.from, q.count);
  } else {
    list = await draftViewerPages(pub.id, { from: q.from, count: q.count });
  }

  const body: ViewerPagesChunk = { pages: list, assets: await viewerAssets(workspace.id, assetIdsIn(list)) };
  const cacheable = source.kind === "snapshot" && !member && !pub.passwordHash;
  return json(body, { headers: { "Cache-Control": cacheable ? "public, max-age=86400" : "private, no-store" } });
}

/** POST /v/products/resolve — SKUs in, live price, stock and photos out. */
export async function resolveProducts({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, resolveProductsBody);
  const [pub] = await db
    .select({ workspaceId: schema.publications.workspaceId })
    .from(schema.publications)
    .where(eq(schema.publications.id, body.publicationId));
  if (!pub) throw notFound("Publication");

  const rows = await db
    .select({ p: schema.products, currency: schema.productFeeds.currency })
    .from(schema.products)
    .innerJoin(schema.productFeeds, eq(schema.productFeeds.id, schema.products.feedId))
    .where(
      and(
        eq(schema.products.workspaceId, pub.workspaceId),
        inArray(schema.products.sku, body.skus),
        eq(schema.products.active, true),
      ),
    );

  const bySku = new Map(rows.map((r) => [r.p.sku, r]));
  const cards: ProductCard[] = body.skus.flatMap((sku) => {
    const r = bySku.get(sku);
    if (!r) return [];
    return [
      {
        sku,
        title: r.p.title,
        description: r.p.description,
        price: r.p.price,
        salePrice: r.p.salePrice,
        currency: r.currency,
        url: r.p.url,
        images: r.p.images,
        availability: r.p.availability,
      },
    ];
  });
  return json(cards, { headers: { "Cache-Control": "public, max-age=300" } });
}

/** GET /v/:ws/:slug/search — Find ?q= text across pages (published publications only). */
export async function search({ req, params, query }: HandlerContext): Promise<Response> {
  const q = (query.get("q") ?? "").trim();
  const row = await findPublication(params.ws, params.slug);
  if (!row || !isPublic(row.pub)) throw notFound("Publication");
  if (!isUnlocked(req, row.pub)) throw passwordRequired(row.pub, row.workspace.name);
  if (q.length < 2) return json([]);

  const hits = await db
    .select({ pageNumber: schema.publicationPages.pageNumber, text: schema.publicationPages.text })
    .from(schema.publicationPages)
    .where(
      and(
        eq(schema.publicationPages.publicationId, row.pub.id),
        containsText(schema.publicationPages.text, q),
      ),
    )
    .orderBy(asc(schema.publicationPages.pageNumber))
    .limit(50);

  const lower = q.toLowerCase();
  return json(
    hits.map((h) => {
      const text = (h.text ?? "").replace(/\s+/g, " ");
      const i = text.toLowerCase().indexOf(lower);
      const start = Math.max(0, i - 40);
      return { pageNumber: h.pageNumber, snippet: (start > 0 ? "…" : "") + text.slice(start, i + q.length + 60) + "…" };
    }),
  );
}

/**
 * POST /v/:ws/:slug/unlock — Check the password; on success set this publication's unlock
 * cookie (30 days). At most 10 wrong tries per reader per 10 minutes.
 */
export async function unlock({ req, params }: HandlerContext): Promise<Response> {
  const row = await findPublication(params.ws, params.slug);
  if (!row || !isPublic(row.pub)) throw notFound("Publication");
  const { pub } = row;
  if (!pub.passwordHash) return noContent();
  checkUnlockRate(req, pub.id);
  const body = await parseBody(req, unlockBody);
  if (!(await verifyPassword(body.password, pub.passwordHash))) {
    throw new HttpError(401, "wrong_password", "That password is not right");
  }
  return new Response(null, { status: 204, headers: { "Set-Cookie": unlockCookie(pub) } });
}

/** POST /v/events — Batched reader analytics events. */
export async function events({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, viewerEventsBody);
  const [pub] = await db
    .select({ id: schema.publications.id })
    .from(schema.publications)
    .where(eq(schema.publications.id, body.publicationId));
  if (!pub) return noContent(); // ignore silently; analytics must never break reading

  const ua = req.headers.get("user-agent") ?? "";
  const device = /mobile|iphone|android/i.test(ua) ? "mobile" : /ipad|tablet/i.test(ua) ? "tablet" : "desktop";
  const referrer = req.headers.get("referer")?.slice(0, 500) ?? null;
  await db.insert(schema.analyticsEvents).values(
    body.events.map((e) => ({
      publicationId: pub.id,
      sessionId: body.sessionId,
      type: e.type,
      pageNumber: e.page ?? null,
      hotspotId: e.hotspotId ?? null,
      sku: e.sku ?? null,
      device,
      referrer,
    })),
  );
  return noContent();
}

/**
 * GET /v/:ws/publications — A workspace's live publications (public archive page), newest first.
 * Cover and page count come from the published snapshot (what readers see), read in SQL so the
 * page list itself is never loaded.
 */
export async function archive({ params }: HandlerContext): Promise<Response> {
  const [workspace] = await db
    .select({ id: schema.workspaces.id, name: schema.workspaces.name, slug: schema.workspaces.slug })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.slug, params.ws));
  if (!workspace) throw notFound("Workspace");
  const snap = schema.publicationSnapshots;
  const rows = await db
    .select({
      name: schema.publications.name,
      slug: schema.publications.slug,
      publishedAt: schema.publications.publishedAt,
      locked: sql<number>`${schema.publications.passwordHash} is not null`,
      cover: sql<string | null>`${snap.data}#>>'{pages,0,images,md}'`,
      pageCount: sql<number>`jsonb_array_length(${snap.data}->'pages')`,
    })
    .from(schema.publications)
    .innerJoin(snap, eq(snap.id, schema.publications.publishedSnapshotId))
    .where(and(eq(schema.publications.workspaceId, workspace.id), eq(schema.publications.status, "live")))
    .orderBy(desc(schema.publications.publishedAt))
    .limit(200);
  const body: ArchiveResponse = {
    workspace: { name: workspace.name, slug: workspace.slug },
    items: rows.map((r) => ({
      name: r.name,
      slug: r.slug,
      coverUrl: r.cover,
      pageCount: Number(r.pageCount),
      publishedAt: r.publishedAt?.toISOString() ?? null,
      locked: !!r.locked,
    })),
  };
  return json(body, { headers: { "Cache-Control": "public, max-age=60" } });
}
