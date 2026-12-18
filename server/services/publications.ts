import { db, schema } from "@/server/db/client";
import { file_url, move_file } from "@/server/services/storage";
import { forget_upload, require_completed_upload, upload_data_key } from "@/server/services/uploads";
import type { PageImages, PublicationDetail, PublicationSummary, ViewerPage } from "@/types/api";
import type { WorkspaceRole } from "@/types/enums";
import type { Publication } from "@/types/models";
import type { TocEntry } from "@/types/overlay";
import type { PageImageKeys } from "@/types/settings";
import { and, asc, between, eq, gt, like, max, or } from "drizzle-orm";
import { api_key_access, is_api_key_user } from "@/server/auth/api_keys";
import { check_role } from "@/server/auth/session";
import { HttpError } from "@/server/http/responses";
import { require_room } from "./plan";

export const p = schema.publications;
const pages = schema.publication_pages;

/**
 * Loads a publication with its workspace and the caller's role in ONE query, then checks
 * the role (404 "Publication" for non-members). Runs on every editor autosave and poll.
 */
export async function require_publication(user_id: string, id: string, min_role: WorkspaceRole) {
  if (is_api_key_user(user_id)) {
    const key = await api_key_access(user_id);
    const [row] = await db
      .select({ pub: p, workspace: schema.workspaces })
      .from(p)
      .innerJoin(schema.workspaces, eq(schema.workspaces.id, p.workspaceId))
      .where(eq(p.id, id));
    const role = key && row && row.pub.workspaceId === key.workspaceId ? key.role : null;
    return check_role(row ? { ...row, role } : undefined, min_role, "Publication");
  }
  const [row] = await db
    .select({ pub: p, workspace: schema.workspaces, role: schema.workspace_members.role })
    .from(p)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, p.workspaceId))
    .leftJoin(
      schema.workspace_members,
      and(eq(schema.workspace_members.workspaceId, p.workspaceId), eq(schema.workspace_members.userId, user_id)),
    )
    .where(eq(p.id, id));
  return check_role(row, min_role, "Publication");
}

export const image_urls = (keys: PageImageKeys | null): PageImages | null =>
  keys ? { thumb: file_url(keys.thumb), md: file_url(keys.md), lg: file_url(keys.lg), xl: file_url(keys.xl) } : null;

export function to_summary(pub: Publication, cover_keys: PageImageKeys | null): PublicationSummary {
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
    coverUrl: cover_keys ? file_url(cover_keys.md) : null,
    hasUnpublishedChanges: pub.publishedDraftVersion != null && pub.draftVersion !== pub.publishedDraftVersion,
    passwordProtected: !!pub.passwordHash,
    publishedAt: pub.publishedAt?.toISOString() ?? null,
    updatedAt: pub.updatedAt.toISOString(),
    createdAt: pub.createdAt.toISOString(),
  };
}

export async function to_detail(pub: Publication, workspace_slug: string): Promise<PublicationDetail> {
  const [[cover], [snap]] = await Promise.all([
    db
      .select({ keys: pages.imageKeys })
      .from(pages)
      .where(and(eq(pages.publicationId, pub.id), eq(pages.pageNumber, 1))),
    pub.publishedSnapshotId
      ? db
          .select({ version: schema.publication_snapshots.version })
          .from(schema.publication_snapshots)
          .where(eq(schema.publication_snapshots.id, pub.publishedSnapshotId))
      : Promise.resolve([]),
  ]);
  return {
    ...to_summary(pub, cover?.keys ?? null),
    workspaceSlug: workspace_slug,
    viewerUrl: `/v/${workspace_slug}/${pub.slug}`,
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
export function load_draft_pages(publication_id: string, range?: { from: number; count: number }) {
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
        eq(pages.publicationId, publication_id),
        range ? between(pages.pageNumber, range.from, range.from + range.count - 1) : gt(pages.pageNumber, 0), // < 0: pages still being added
      ),
    )
    .orderBy(asc(pages.pageNumber));
}

/** Current draft pages in viewer shape (images resolved to URLs, unconverted pages skipped). */
export async function draft_viewer_pages(publication_id: string, range?: { from: number; count: number }): Promise<ViewerPage[]> {
  const rows = await load_draft_pages(publication_id, range);
  return rows.flatMap((r) => {
    const images = image_urls(r.imageKeys);
    return images ? [{ pageNumber: r.pageNumber, width: r.width, height: r.height, images, overlays: r.overlays }] : [];
  });
}

export type SnapshotData = { draftVersion: number; pages: ViewerPage[]; toc?: TocEntry[] };

/**
 * Freezes the current draft (all pages + hotspots) into a new snapshot, points the
 * publication at it, and returns the updated publication (with `version`).
 */
export async function publish_snapshot(pub: Publication, user_id: string): Promise<{ pub: Publication; version: number }> {
  if (pub.processingStatus !== "ready") {
    throw new HttpError(409, "not_ready", "The PDF is still being converted. Try again when it is ready.");
  }
  const [viewer_pages, [{ last }]] = await Promise.all([
    draft_viewer_pages(pub.id),
    db
      .select({ last: max(schema.publication_snapshots.version) })
      .from(schema.publication_snapshots)
      .where(eq(schema.publication_snapshots.publicationId, pub.id)),
  ]);
  const version = (last ?? 0) + 1;
  const snapshot_id = crypto.randomUUID();
  const data: SnapshotData = { draftVersion: pub.draftVersion, pages: viewer_pages, toc: pub.toc };

  const updated = await db.transaction(async (tx) => {
    await tx.insert(schema.publication_snapshots).values({ id: snapshot_id, publicationId: pub.id, version, data, publishedBy: user_id });
    const [row] = await tx
      .update(p)
      .set({ publishedSnapshotId: snapshot_id, publishedAt: new Date(), publishedDraftVersion: pub.draftVersion })
      .where(eq(p.id, pub.id))
      .returning();
    return row;
  });
  return { pub: updated, version };
}



/** Slugs in this workspace equal to `root` or starting with `root-` (for uniqueSlug). */
export const taken_slugs = (workspace_id: string) => async (root: string) =>
  (
    await db
      .select({ slug: p.slug })
      .from(p)
      .where(and(eq(p.workspaceId, workspace_id), or(eq(p.slug, root), like(p.slug, `${root}-%`))))
  ).map((r) => r.slug);

/** Moves a finished PDF upload into the publication as a new source row. */
export async function add_source(workspace: Parameters<typeof require_room>[0], publication_id: string, upload_key: string, user_id: string) {
  const upload = await require_completed_upload(upload_key, user_id, "application/pdf");
  await require_room(workspace, "storageMb", upload.size ?? 0);
  const source_id = crypto.randomUUID();
  const file_key = `pdfs/${publication_id}/${source_id}.pdf`;
  await move_file(upload_data_key(upload_key), file_key);
  await db.insert(schema.publication_sources).values({
    id: source_id,
    publicationId: publication_id,
    fileKey: file_key,
    fileName: upload.fileName,
    fileSize: upload.size ?? 0,
    uploadedBy: user_id,
  });
  await forget_upload(upload_key);
  return source_id;
}
