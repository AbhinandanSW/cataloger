import { detect_type, parse_feed, read_feed_source, suggest_mapping } from "@/server/services/feed_parser";
import { preview_feed_body, type FeedPreview } from "@/types/api";
import { HttpError, json, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_feed } from "@/server/services/feeds";
import { require_completed_upload, upload_data_key } from "@/server/services/uploads";

/**
 * POST /feeds/preview — Reads the first rows of a feed (URL or uploaded file),
 * detects its format and suggests a column mapping. Nothing is saved.
 */
export async function preview_feed({ req, user }: AuthedContext): Promise<Response> {
  const body = await parse_body(req, preview_feed_body);
  let text: string;
  let table: ReturnType<typeof parse_feed>;
  let type: ReturnType<typeof detect_type>;
  let hint = body.sourceType;
  try {
    if (body.feedId) {
      const { feed } = await require_feed(user.id, body.feedId, "admin");
      hint ??= feed.sourceType;
      text = await read_feed_source(feed);
    } else if (body.uploadKey) {
      await require_completed_upload(body.uploadKey, user.id, "text/feed");
      text = await read_feed_source({ sourceUrl: null, fileKey: upload_data_key(body.uploadKey) });
    } else {
      text = await read_feed_source({ sourceUrl: body.sourceUrl!, fileKey: null });
    }
    type = detect_type(text, hint);
    table = parse_feed(text, type);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(422, "feed_unreadable", err instanceof Error ? err.message : "Could not read the feed");
  }
  if (table.columns.length === 0 || table.rows.length === 0) {
    throw new HttpError(422, "feed_empty", "No product rows found. Check the format and the first line (column names).");
  }
  const res: FeedPreview = {
    type,
    columns: table.columns,
    sample: table.rows.slice(0, 8),
    totalRows: table.rows.length,
    suggested: suggest_mapping(table.columns),
  };
  return json(res);
}
