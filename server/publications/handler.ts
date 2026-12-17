import { and, count, desc, eq, gt, isNull, like, ne, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { z } from "zod";
import { atomic, db, schema } from "@/db/client";
import {
  changeStatusBody,
  createPublicationBody,
  duplicatePublicationBody,
  insertPagesBody,
  listPublicationsQuery,
  replacePdfBody,
  updatePublicationBody,
  type ProgressResponse,
  type PublicationListResponse,
  type VersionSummary,
} from "@/types/api";
import { isPublicStatus } from "@/types/enums";
import { EMPTY_OVERLAYS } from "@/types/overlay";
import type { PageImageKeys } from "@/types/settings";
import { hashPassword } from "@/server/services/password";
import { pageRefStatements } from "@/server/services/productRefs";
import { enqueueJob } from "@/server/services/jobs";
import { copyFile, deletePrefix, moveFile } from "@/server/services/storage";
import { uniqueSlug } from "@/utils/slug";
import { actingUserId } from "../_lib/apiKeys";
import { requireWorkspaceRole } from "../_lib/auth";
import { allowedDetectOptions, requireFeature, requireRoom, requireRoomToGoLive } from "../_lib/plan";
import { assertFolderInWorkspace } from "../_lib/folders";
import { badRequest, conflict, containsText, created, json, noContent, notFound, parseBody, parseParams } from "../_lib/http";
import { publishSnapshot, requirePublication, toDetail, toSummary, type SnapshotData } from "../_lib/publications";
import type { AuthedContext } from "../_lib/router";
import { forgetUpload, requireCompletedUpload, uploadDataKey } from "../uploads/handler";

const p = schema.publications;

/** Slugs in this workspace equal to `root` or starting with `root-` (for uniqueSlug). */
export const takenSlugs = (workspaceId: string) => async (root: string) =>
  (
    await db
      .select({ slug: p.slug })
      .from(p)
      .where(and(eq(p.workspaceId, workspaceId), or(eq(p.slug, root), like(p.slug, `${root}-%`))))
  ).map((r) => r.slug);

/** GET /workspaces/:ws/publications — List with ?folder=&status=&q=. Archived only when asked for. */
export async function list({ user, params, query }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "viewer");
  const q = parseParams(Object.fromEntries(query), listPublicationsQuery);

  // Scope (workspace, folder, search) is shared by the list and the per-status counts.
  const scope: SQL[] = [eq(p.workspaceId, workspace.id)];
  if (q.folder === "none") scope.push(isNull(p.folderId));
  else if (q.folder) scope.push(eq(p.folderId, q.folder));
  if (q.q) scope.push(containsText(p.name, q.q));
  const where = [...scope, q.status ? eq(p.status, q.status) : ne(p.status, "archived")];

  const rows = await db
    .select({ pub: p, cover: schema.publicationPages.imageKeys })
    .from(p)
    .leftJoin(
      schema.publicationPages,
      and(eq(schema.publicationPages.publicationId, p.id), eq(schema.publicationPages.pageNumber, 1)),
    )
    .where(and(...where))
    .orderBy(desc(p.updatedAt))
    .limit(500);

  const countRows = await db
    .select({ status: p.status, n: count() })
    .from(p)
    .where(and(...scope))
    .groupBy(p.status);
  const counts = { draft: 0, unlisted: 0, live: 0, archived: 0 };
  for (const c of countRows) counts[c.status] = c.n;

  const body: PublicationListResponse = { items: rows.map((r) => toSummary(r.pub, r.cover)), nextCursor: null, counts };
  return json(body);
}

/** POST /workspaces/:ws/publications — Create from an uploaded PDF and queue conversion. */
export async function create({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "editor");
  const body = await parseBody(req, createPublicationBody);
  if (body.folderId) await assertFolderInWorkspace(body.folderId, workspace.id);
  const upload = await requireCompletedUpload(body.uploadKey, user.id, "application/pdf");
  await requireRoom(workspace, "storageMb", upload.size ?? 0);
  const autoHotspots = allowedDetectOptions(workspace, body.autoHotspots);

  const id = crypto.randomUUID();
  const sourceId = crypto.randomUUID();
  const fileKey = `pdfs/${id}/${sourceId}.pdf`;
  const slug = await uniqueSlug(body.name, takenSlugs(workspace.id));

  await moveFile(uploadDataKey(body.uploadKey), fileKey);
  const pub = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(p)
      .values({
        id,
        workspaceId: workspace.id,
        folderId: body.folderId ?? null,
        createdBy: user.id,
        name: body.name,
        slug,
        layout: body.layout,
        currentSourceId: sourceId,
      })
      .returning();
    await tx.insert(schema.publicationSources).values({
      id: sourceId,
      publicationId: id,
      fileKey,
      fileName: upload.fileName,
      fileSize: upload.size ?? 0,
      uploadedBy: user.id,
    });
    return row;
  });
  await forgetUpload(body.uploadKey);
  await enqueueJob("pdf.process", { publicationId: id, sourceId, ...(autoHotspots ? { autoHotspots } : {}) });

  return created(toSummary(pub, null));
}

/** GET /publications/:id — Publication details. */
export async function get({ user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "viewer");
  return json(await toDetail(pub, workspace.slug));
}

/** PATCH /publications/:id — Rename, change slug, move folder, layout, contents, password, viewer settings. */
export async function update({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const body = await parseBody(req, updatePublicationBody);
  if (body.folderId) await assertFolderInWorkspace(body.folderId, workspace.id);
  if (body.slug && body.slug !== pub.slug && (await takenSlugs(workspace.id)(body.slug)).includes(body.slug)) {
    throw conflict("Another publication in this workspace already uses this address", { slug: body.slug });
  }
  if (Object.values(body).every((v) => v === undefined)) return json(await toDetail(pub, workspace.slug));

  if (body.toc) {
    const bad = body.toc.find((e) => e.page > pub.pageCount);
    if (bad) throw badRequest(`"${bad.title}" points to page ${bad.page}, but there are ${pub.pageCount} pages`);
    if (new Set(body.toc.map((e) => e.id)).size !== body.toc.length) throw badRequest("Duplicate table of contents entry id");
  }

  if (body.alias && body.alias !== pub.alias) {
    const [taken] = await db.select({ id: p.id }).from(p).where(eq(p.alias, body.alias));
    if (taken) throw conflict("This short link is already taken. Try another one.", { alias: body.alias });
  }

  const { password, ...fields } = body;
  if (password) requireFeature(workspace, "passwordProtection");
  // Publication settings may not switch on what the workspace's plan lacks.
  if (fields.settings?.codeInjection?.trim() && fields.settings.codeInjection !== pub.settings.codeInjection) requireFeature(workspace, "customCode");
  if (fields.settings?.googleAnalyticsId && fields.settings.googleAnalyticsId !== pub.settings.googleAnalyticsId) requireFeature(workspace, "googleAnalytics");
  const [updated] = await db
    .update(p)
    // undefined fields are skipped; the contents are part of the draft, like hotspots
    .set({
      ...fields,
      ...(fields.toc ? { draftVersion: sql`${p.draftVersion} + 1` } : {}),
      // A new password (or none) also signs out every reader who unlocked the old one.
      ...(password !== undefined ? { passwordHash: password === null ? null : await hashPassword(password) } : {}),
    })
    .where(eq(p.id, pub.id))
    .returning();
  return json(await toDetail(updated, workspace.slug));
}

/** DELETE /publications/:id — Delete publication, pages and files. */
export async function remove({ user, params }: AuthedContext): Promise<Response> {
  const { pub } = await requirePublication(user.id, params.id, "editor");
  await db.delete(p).where(eq(p.id, pub.id));
  await Promise.all([deletePrefix(`pages/${pub.id}`), deletePrefix(`pdfs/${pub.id}`)]);
  return noContent();
}

/** GET /publications/:id/progress — Conversion status + pages done (polled by the UI). */
export async function progress({ user, params }: AuthedContext): Promise<Response> {
  const { pub } = await requirePublication(user.id, params.id, "viewer");
  const body: ProgressResponse = {
    processingStatus: pub.processingStatus,
    processingProgress: pub.processingProgress,
    processingError: pub.processingError,
    pageCount: pub.pageCount,
  };
  return json(body);
}

/**
 * POST /publications/:id/status — Draft / unlisted / live / archived, now or scheduled.
 * Going unlisted or live for the first time publishes the current draft automatically.
 * Scheduled changes are applied by the worker (workers/schedules.ts).
 */
export async function changeStatus({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const body = await parseBody(req, changeStatusBody);

  if (body.at === null) {
    // Cancel a scheduled change.
    if (body.status !== "live" && body.status !== "draft") throw badRequest("Only going live or back to draft can be scheduled");
    const [updated] = await db
      .update(p)
      .set(body.status === "live" ? { publishAt: null } : { unpublishAt: null })
      .where(eq(p.id, pub.id))
      .returning();
    return json(await toDetail(updated, workspace.slug));
  }
  if (body.at) {
    requireFeature(workspace, "scheduling");
    const at = new Date(body.at);
    if (at.getTime() <= Date.now()) throw badRequest("Scheduled time must be in the future");
    if (body.status !== "live" && body.status !== "draft") throw badRequest("Only going live or back to draft can be scheduled");
    const [updated] = await db
      .update(p)
      .set(body.status === "live" ? { publishAt: at } : { unpublishAt: at })
      .where(eq(p.id, pub.id))
      .returning();
    return json(await toDetail(updated, workspace.slug));
  }

  if (isPublicStatus(body.status)) await requireRoomToGoLive(workspace, pub);
  let current = pub;
  if (isPublicStatus(body.status) && !pub.publishedSnapshotId) {
    current = (await publishSnapshot(pub, await actingUserId(user, workspace))).pub; // throws 409 while still converting
  }
  const [updated] = await db
    .update(p)
    .set({
      status: body.status,
      archivedAt: body.status === "archived" ? new Date() : null,
      ...(body.status === "live" ? { publishAt: null } : {}),
      ...(body.status === "draft" ? { unpublishAt: null } : {}),
    })
    .where(eq(p.id, current.id))
    .returning();
  return json(await toDetail(updated, workspace.slug));
}

/** POST /publications/:id/publish — Freeze draft hotspots into a new snapshot. */
export async function publish({ user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const { pub: updated } = await publishSnapshot(pub, await actingUserId(user, workspace));
  return json(await toDetail(updated, workspace.slug));
}

/** GET /publications/:id/versions — Published snapshot history. */
export async function versions({ user, params }: AuthedContext): Promise<Response> {
  const { pub } = await requirePublication(user.id, params.id, "viewer");
  const rows = await db
    .select({
      version: schema.publicationSnapshots.version,
      createdAt: schema.publicationSnapshots.createdAt,
      name: schema.users.name,
    })
    .from(schema.publicationSnapshots)
    .innerJoin(schema.users, eq(schema.users.id, schema.publicationSnapshots.publishedBy))
    .where(eq(schema.publicationSnapshots.publicationId, pub.id))
    .orderBy(desc(schema.publicationSnapshots.version));
  const body: VersionSummary[] = rows.map((r) => ({
    version: r.version,
    publishedAt: r.createdAt.toISOString(),
    publishedBy: r.name,
  }));
  return json(body);
}

/**
 * POST /publications/:id/versions/:version/restore — Copy a published version's hotspots and
 * table of contents back into the draft (the pages themselves stay as they are now).
 */
export async function restoreVersion({ user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const { version } = parseParams(params, z.object({ version: z.coerce.number().int().min(1) }));
  if (pub.processingStatus !== "ready") throw conflict("Wait until the PDF has finished converting.");
  const [snap] = await db
    .select()
    .from(schema.publicationSnapshots)
    .where(and(eq(schema.publicationSnapshots.publicationId, pub.id), eq(schema.publicationSnapshots.version, version)));
  if (!snap) throw notFound("Version");
  const data = snap.data as SnapshotData;
  const byNumber = new Map(data.pages.map((pg) => [pg.pageNumber, pg.overlays]));
  const pagesTable = schema.publicationPages;

  const rows = await db
    .select({ id: pagesTable.id, pageNumber: pagesTable.pageNumber })
    .from(pagesTable)
    .where(and(eq(pagesTable.publicationId, pub.id), gt(pagesTable.pageNumber, 0)));
  const statements: SQLWrapper[] = [];
  for (const r of rows) {
    const overlays = byNumber.get(r.pageNumber) ?? EMPTY_OVERLAYS;
    // Page jumps beyond the current page count would not validate: clamp them.
    const items = overlays.items.map((h) =>
      h.action.type === "page" ? { ...h, action: { ...h.action, page: Math.min(h.action.page, rows.length) } } : h,
    );
    const restored = { ...overlays, items };
    statements.push(
      db
        .update(pagesTable)
        .set({ overlays: restored, overlaysVersion: sql`${pagesTable.overlaysVersion} + 1`, updatedBy: user.id })
        .where(eq(pagesTable.id, r.id)),
      ...pageRefStatements(pub.id, r.pageNumber, restored),
    );
  }
  statements.push(
    db
      .update(p)
      .set({ toc: (data.toc ?? []).filter((e) => e.page <= rows.length), draftVersion: sql`${p.draftVersion} + 1` })
      .where(eq(p.id, pub.id)),
  );
  await atomic(statements);
  const [updated] = await db.select().from(p).where(eq(p.id, pub.id));
  return json(await toDetail(updated, workspace.slug));
}

/** Moves a finished PDF upload into the publication as a new source row. */
async function addSource(workspace: Parameters<typeof requireRoom>[0], publicationId: string, uploadKey: string, userId: string) {
  const upload = await requireCompletedUpload(uploadKey, userId, "application/pdf");
  await requireRoom(workspace, "storageMb", upload.size ?? 0);
  const sourceId = crypto.randomUUID();
  const fileKey = `pdfs/${publicationId}/${sourceId}.pdf`;
  await moveFile(uploadDataKey(uploadKey), fileKey);
  await db.insert(schema.publicationSources).values({
    id: sourceId,
    publicationId,
    fileKey,
    fileName: upload.fileName,
    fileSize: upload.size ?? 0,
    uploadedBy: userId,
  });
  await forgetUpload(uploadKey);
  return sourceId;
}

/**
 * POST /publications/:id/replace-pdf — New PDF, same address. Hotspots stay on the same page
 * numbers; pages beyond the new page count are removed. Readers keep the published version
 * until you publish again.
 */
export async function replacePdf({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const body = await parseBody(req, replacePdfBody);
  if (pub.processingStatus === "queued" || pub.processingStatus === "processing") throw conflict("The PDF is still being converted.");
  const sourceId = await addSource(workspace, pub.id, body.uploadKey, user.id);
  const [updated] = await db
    .update(p)
    .set({ currentSourceId: sourceId, processingStatus: "queued", processingProgress: 0, processingError: null })
    .where(eq(p.id, pub.id))
    .returning();
  const autoHotspots = allowedDetectOptions(workspace, body.autoHotspots);
  await enqueueJob("pdf.process", { publicationId: pub.id, sourceId, ...(autoHotspots ? { autoHotspots } : {}) });
  return json(await toDetail(updated, workspace.slug), { status: 202 });
}

/** POST /publications/:id/pages/insert — Add the pages of another PDF after page `after` (0 = first). */
export async function insertPages({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const body = await parseBody(req, insertPagesBody);
  if (pub.processingStatus !== "ready") throw conflict("Wait until the PDF has finished converting.");
  if (body.after > pub.pageCount) throw badRequest(`There are only ${pub.pageCount} pages`);
  const sourceId = await addSource(workspace, pub.id, body.uploadKey, user.id);
  const [updated] = await db
    .update(p)
    .set({ processingStatus: "queued", processingProgress: 0, processingError: null })
    .where(eq(p.id, pub.id))
    .returning();
  await enqueueJob("pdf.process", {
    publicationId: pub.id,
    sourceId,
    insertAfter: body.after,
    ...(allowedDetectOptions(workspace, body.autoHotspots) ? { autoHotspots: allowedDetectOptions(workspace, body.autoHotspots) } : {}),
  });
  return json(await toDetail(updated, workspace.slug), { status: 202 });
}

/**
 * POST /publications/:id/duplicate — Copy with all pages, hotspots and contents, as a new draft.
 * Files are copied so either publication can be deleted on its own.
 */
export async function duplicate({ req, user, params }: AuthedContext): Promise<Response> {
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
