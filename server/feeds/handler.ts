import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db/client";
import { createFeedBody, previewFeedBody, updateFeedBody, type FeedPreview } from "@/types/api";
import { detectType, parseFeed, readFeedSource, REQUIRED_FIELDS, suggestMapping } from "@/server/services/feedParser";
import { enqueueJob } from "@/server/services/jobs";
import { deletePrefix, moveFile } from "@/server/services/storage";
import { requireWorkspaceRole } from "../_lib/auth";
import { requireFeed, toFeedSummaries, toRunSummary } from "../_lib/feeds";
import { HttpError, badRequest, created, json, noContent, parseBody } from "../_lib/http";
import { requireFeature, requireRoom, workspacePlanById } from "../_lib/plan";
import type { AuthedContext } from "../_lib/router";
import { forgetUpload, requireCompletedUpload, uploadDataKey } from "../uploads/handler";

const f = schema.productFeeds;

const feedFileKey = (feedId: string) => `feeds/${feedId}/source.txt`;

function assertRequiredMapped(mapping: Record<string, string | undefined>) {
  const missing = REQUIRED_FIELDS.filter((k) => !mapping[k]);
  if (missing.length) throw badRequest(`Map these fields first: ${missing.join(", ")}`, { fieldMapping: missing });
}

/** GET /workspaces/:ws/feeds — Feeds with last sync status. */
export async function list({ user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "viewer");
  const feeds = await db.select().from(f).where(eq(f.workspaceId, workspace.id)).orderBy(asc(f.name));
  return json(await toFeedSummaries(feeds));
}

/**
 * POST /feeds/preview — Reads the first rows of a feed (URL or uploaded file),
 * detects its format and suggests a column mapping. Nothing is saved.
 */
export async function preview({ req, user }: AuthedContext): Promise<Response> {
  const body = await parseBody(req, previewFeedBody);
  let text: string;
  let hint = body.sourceType;
  try {
    if (body.feedId) {
      const { feed } = await requireFeed(user.id, body.feedId, "admin");
      hint ??= feed.sourceType;
      text = await readFeedSource(feed);
    } else if (body.uploadKey) {
      await requireCompletedUpload(body.uploadKey, user.id, "text/feed");
      text = await readFeedSource({ sourceUrl: null, fileKey: uploadDataKey(body.uploadKey) });
    } else {
      text = await readFeedSource({ sourceUrl: body.sourceUrl!, fileKey: null });
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(422, "feed_unreadable", err instanceof Error ? err.message : "Could not read the feed");
  }
  const type = detectType(text, hint);
  const table = parseFeed(text, type);
  if (table.columns.length === 0 || table.rows.length === 0) {
    throw new HttpError(422, "feed_empty", "No product rows found. Check the format and the first line (column names).");
  }
  const res: FeedPreview = {
    type,
    columns: table.columns,
    sample: table.rows.slice(0, 8),
    totalRows: table.rows.length,
    suggested: suggestMapping(table.columns),
  };
  return json(res);
}

/** POST /workspaces/:ws/feeds — Connect a feed (admin+) and run its first sync. */
export async function create({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "admin");
  requireFeature(workspace, "products");
  await requireRoom(workspace, "feeds");
  const body = await parseBody(req, createFeedBody);
  assertRequiredMapped(body.fieldMapping);

  const id = crypto.randomUUID();
  let fileKey: string | null = null;
  if (body.uploadKey) {
    await requireCompletedUpload(body.uploadKey, user.id, "text/feed");
    fileKey = feedFileKey(id);
    await moveFile(uploadDataKey(body.uploadKey), fileKey);
    await forgetUpload(body.uploadKey);
  }

  const [feed] = await db
    .insert(f)
    .values({
      id,
      workspaceId: workspace.id,
      name: body.name,
      sourceType: body.sourceType,
      sourceUrl: body.sourceUrl ?? null,
      fileKey,
      fieldMapping: body.fieldMapping,
      currency: body.currency.toUpperCase(),
      syncIntervalMinutes: body.syncIntervalMinutes,
    })
    .returning();

  // The workspace's first feed becomes its default for product hotspots.
  if (!workspace.settings.productFeedId) {
    await db
      .update(schema.workspaces)
      .set({ settings: { ...workspace.settings, productFeedId: id } })
      .where(eq(schema.workspaces.id, workspace.id));
  }

  await enqueueJob("feed.sync", { feedId: id });
  const [summary] = await toFeedSummaries([feed]);
  return created(summary);
}

/** GET /feeds/:id — Feed details and mapping. */
export async function get({ user, params }: AuthedContext): Promise<Response> {
  const { feed } = await requireFeed(user.id, params.id, "viewer");
  const [summary] = await toFeedSummaries([feed]);
  return json(summary);
}

/** PATCH /feeds/:id — Edit mapping, URL, file or schedule (admin+). Re-syncs when the source or mapping changed. */
export async function update({ req, user, params }: AuthedContext): Promise<Response> {
  const { feed } = await requireFeed(user.id, params.id, "admin");
  const body = await parseBody(req, updateFeedBody);
  if (body.fieldMapping) assertRequiredMapped(body.fieldMapping);

  let fileKey = feed.fileKey;
  if (body.uploadKey) {
    await requireCompletedUpload(body.uploadKey, user.id, "text/feed");
    fileKey = feedFileKey(feed.id);
    await moveFile(uploadDataKey(body.uploadKey), fileKey);
    await forgetUpload(body.uploadKey);
  }

  const { uploadKey, ...rest } = body;
  const [updated] = await db
    .update(f)
    .set({
      ...rest, // undefined fields are skipped
      ...(uploadKey ? { fileKey, sourceUrl: null } : {}),
      ...(rest.sourceUrl ? { fileKey: null } : {}),
      ...(rest.currency ? { currency: rest.currency.toUpperCase() } : {}),
    })
    .where(eq(f.id, feed.id))
    .returning();

  if (uploadKey || rest.sourceUrl || rest.fieldMapping || rest.sourceType) await enqueueJob("feed.sync", { feedId: feed.id });
  const [summary] = await toFeedSummaries([updated]);
  return json(summary);
}

/** DELETE /feeds/:id — Disconnect a feed and delete its products (admin+). */
export async function remove({ user, params }: AuthedContext): Promise<Response> {
  const { feed, workspace } = await requireFeed(user.id, params.id, "admin");
  await db.delete(f).where(eq(f.id, feed.id)); // products + runs cascade
  if (workspace.settings.productFeedId === feed.id) {
    const { productFeedId: _drop, ...settings } = workspace.settings;
    void _drop;
    await db.update(schema.workspaces).set({ settings }).where(eq(schema.workspaces.id, workspace.id));
  }
  await deletePrefix(`feeds/${feed.id}`);
  return noContent();
}

/** POST /feeds/:id/sync — Queue a sync now. */
export async function sync({ user, params }: AuthedContext): Promise<Response> {
  const { feed } = await requireFeed(user.id, params.id, "editor");
  requireFeature(await workspacePlanById(feed.workspaceId), "products");
  const [summary] = await toFeedSummaries([feed]);
  if (!summary.syncing) await enqueueJob("feed.sync", { feedId: feed.id });
  return json({ ...summary, syncing: true }, { status: 202 });
}

/** GET /feeds/:id/runs — Sync history with counts and errors. */
export async function runs({ user, params }: AuthedContext): Promise<Response> {
  const { feed } = await requireFeed(user.id, params.id, "viewer");
  const rows = await db
    .select()
    .from(schema.feedSyncRuns)
    .where(eq(schema.feedSyncRuns.feedId, feed.id))
    .orderBy(desc(schema.feedSyncRuns.startedAt))
    .limit(30);
  return json(rows.map(toRunSummary));
}
