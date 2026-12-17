import { detectType, parseFeed, readFeedSource, suggestMapping } from "@/server/services/feed_parser";
import { previewFeedBody, type FeedPreview } from "@/types/api";
import { HttpError, json, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requireFeed } from "@/server/services/feeds";
import { requireCompletedUpload, uploadDataKey } from "@/server/services/uploads";

/**
 * POST /feeds/preview — Reads the first rows of a feed (URL or uploaded file),
 * detects its format and suggests a column mapping. Nothing is saved.
 */
export async function preview_feed({ req, user }: AuthedContext): Promise<Response> {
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
