import { db, schema } from "@/server/db/client";
import { fileUrl, moveFile } from "@/server/services/storage";
import { forgetUpload, requireCompletedUpload, uploadDataKey } from "@/server/services/uploads";
import type { PageImages, PublicationDetail, PublicationSummary, ViewerPage } from "@/types/api";
import type { WorkspaceRole } from "@/types/enums";
import type { Publication } from "@/types/models";
import type { TocEntry } from "@/types/overlay";
import type { PageImageKeys } from "@/types/settings";
import { and, asc, between, eq, gt, like, max, or } from "drizzle-orm";
import { apiKeyAccess, isApiKeyUser } from "@/server/auth/api_keys";
import { checkRole } from "@/server/auth/session";
import { HttpError } from "@/server/http/responses";
import { requireRoom } from "./plan";

export const p = schema.publications;
const pages = schema.publicationPages;

/**
 * Loads a publication with its workspace and the caller's role in ONE query, then checks
 * the role (404 "Publication" for non-members). Runs on every editor autosave and poll.
 */
export async function requirePublication(userId: string, id: string, minRole: WorkspaceRole) {
  if (isApiKeyUser(userId)) {
    const key = await apiKeyAccess(userId);
    const [row] = await db
      .select({ pub: p, workspace: schema.workspaces })
      .from(p)
      .innerJoin(schema.workspaces, eq(schema.workspaces.id, p.workspaceId))
      .where(eq(p.id, id));
    const role = key && row && row.pub.workspaceId === key.workspaceId ? key.role : null;
    return checkRole(row ? { ...row, role } : undefined, minRole, "Publication");
  }
  const [row] = await db
    .select({ pub: p, workspace: schema.workspaces, role: schema.workspaceMembers.role })
    .from(p)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, p.workspaceId))
    .leftJoin(
      schema.workspaceMembers,
      and(eq(schema.workspaceMembers.workspaceId, p.workspaceId), eq(schema.workspaceMembers.userId, userId)),
    )
    .where(eq(p.id, id));
  return checkRole(row, minRole, "Publication");
}

export const imageUrls = (keys: PageImageKeys | null): PageImages | null =>
  keys ? { thumb: fileUrl(keys.thumb), md: fileUrl(keys.md), lg: fileUrl(keys.lg), xl: fileUrl(keys.xl) } : null;

export function toSummary(pub: Publication, coverKeys: PageImageKeys | null): PublicationSummary {
  return {
    id: pub.id,
    name: pub.name,
    slug: pub.slug,
    folderId: pub.folderId,
    status: pub.status,
    processingStatus: pub.processingStatus,
    processingProgress: pub.processingProgress,
    processingError: pub.processingError,
    pageCount: pub.pageCount,
    layout: pub.layout,
    coverUrl: coverKeys ? fileUrl(coverKeys.md) : null,
    hasUnpublishedChanges: pub.publishedDraftVersion != null && pub.draftVersion !== pub.publishedDraftVersion,
    passwordProtected: !!pub.passwordHash,
    publishedAt: pub.publishedAt?.toISOString() ?? null,
    updatedAt: pub.updatedAt.toISOString(),
    createdAt: pub.createdAt.toISOString(),
  };
}

export async function toDetail(pub: Publication, workspaceSlug: string): Promise<PublicationDetail> {
  const [[cover], [snap]] = await Promise.all([
    db
      .select({ keys: pages.imageKeys })
      .from(pages)
      .where(and(eq(pages.publicationId, pub.id), eq(pages.pageNumber, 1))),
    pub.publishedSnapshotId
      ? db
          .select({ version: schema.publicationSnapshots.version })
          .from(schema.publicationSnapshots)
          .where(eq(schema.publicationSnapshots.id, pub.publishedSnapshotId))
      : Promise.resolve([]),
  ]);
  return {
    ...toSummary(pub, cover?.keys ?? null),
    workspaceSlug,
    viewerUrl: `/v/${workspaceSlug}/${pub.slug}`,
    publishedVersion: snap?.version ?? null,
    toc: pub.toc,
    recipe: pub.recipe ?? null,
    alias: pub.alias,
    settings: pub.settings,
    publishAt: pub.publishAt?.toISOString() ?? null,
    unpublishAt: pub.unpublishAt?.toISOString() ?? null,
  };
}

/** Draft pages with only the columns editor and viewer need (never the large `text`). */
export function loadDraftPages(publicationId: string, range?: { from: number; count: number }) {
  return db
    .select({
      id: pages.id,
      pageNumber: pages.pageNumber,
      width: pages.width,
      height: pages.height,
      imageKeys: pages.imageKeys,
      overlays: pages.overlays,
      overlaysVersion: pages.overlaysVersion,
    })
    .from(pages)
    .where(
      and(
        eq(pages.publicationId, publicationId),
        range ? between(pages.pageNumber, range.from, range.from + range.count - 1) : gt(pages.pageNumber, 0), // < 0: pages still being added
      ),
    )
    .orderBy(asc(pages.pageNumber));
}

/** Current draft pages in viewer shape (images resolved to URLs, unconverted pages skipped). */
export async function draftViewerPages(publicationId: string, range?: { from: number; count: number }): Promise<ViewerPage[]> {
  const rows = await loadDraftPages(publicationId, range);
  return rows.flatMap((r) => {
    const images = imageUrls(r.imageKeys);
    return images ? [{ pageNumber: r.pageNumber, width: r.width, height: r.height, images, overlays: r.overlays }] : [];
  });
}

export type SnapshotData = { draftVersion: number; pages: ViewerPage[]; toc?: TocEntry[] };

/**
 * Freezes the current draft (all pages + hotspots) into a new snapshot, points the
 * publication at it, and returns the updated publication (with `version`).
 */
export async function publishSnapshot(pub: Publication, userId: string): Promise<{ pub: Publication; version: number }> {
  if (pub.processingStatus !== "ready") {
    throw new HttpError(409, "not_ready", "The PDF is still being converted. Try again when it is ready.");
  }
  const [viewerPages, [{ last }]] = await Promise.all([
    draftViewerPages(pub.id),
    db
      .select({ last: max(schema.publicationSnapshots.version) })
      .from(schema.publicationSnapshots)
      .where(eq(schema.publicationSnapshots.publicationId, pub.id)),
  ]);
  const version = (last ?? 0) + 1;
  const snapshotId = crypto.randomUUID();
  const data: SnapshotData = { draftVersion: pub.draftVersion, pages: viewerPages, toc: pub.toc };

  const updated = await db.transaction(async (tx) => {
    await tx.insert(schema.publicationSnapshots).values({ id: snapshotId, publicationId: pub.id, version, data, publishedBy: userId });
    const [row] = await tx
      .update(p)
      .set({ publishedSnapshotId: snapshotId, publishedAt: new Date(), publishedDraftVersion: pub.draftVersion })
      .where(eq(p.id, pub.id))
      .returning();
    return row;
  });
  return { pub: updated, version };
}



/** Slugs in this workspace equal to `root` or starting with `root-` (for uniqueSlug). */
export const takenSlugs = (workspaceId: string) => async (root: string) =>
  (
    await db
      .select({ slug: p.slug })
      .from(p)
      .where(and(eq(p.workspaceId, workspaceId), or(eq(p.slug, root), like(p.slug, `${root}-%`))))
  ).map((r) => r.slug);

/** Moves a finished PDF upload into the publication as a new source row. */
export async function addSource(workspace: Parameters<typeof requireRoom>[0], publicationId: string, uploadKey: string, userId: string) {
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
