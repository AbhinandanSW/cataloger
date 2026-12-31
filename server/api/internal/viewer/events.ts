import { db, schema } from "@/server/db/client";
import {
    viewer_events_body,
} from "@/types/api";
import { no_content, parse_body } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";
import { client_ip, count_hit } from "@/server/http/rate_limit";
import { readable_publication } from "@/server/services/viewer";

/** Beacon batches per minute from one reader (address or, without a trusted proxy, reading session) and for one publication; more are dropped quietly. */
const MAX_BATCHES_PER_MINUTE = 120;
const MAX_BATCHES_PER_PUBLICATION = 3000;

/** POST /v/events — Batched reader analytics events. A flood from one address is dropped, never refused. */
export async function track_events({ req }: HandlerContext): Promise<Response> {
  const body = await parse_body(req, viewer_events_body);
  const ip = client_ip(req);
  const reader = ip === "local" ? body.sessionId : ip;
  if ((await count_hit(`events:${reader}`, 60_000)) > MAX_BATCHES_PER_MINUTE) return no_content();
  // Only what a reader can really open counts. Ignored silently; analytics must never break reading.
  const pub = (await readable_publication(req, body.publicationId))?.pub;
  if (!pub) return no_content();
  if ((await count_hit(`events-of:${pub.id}`, 60_000)) > MAX_BATCHES_PER_PUBLICATION) return no_content();

  const ua = req.headers.get("user-agent") ?? "";
  const device = /mobile|iphone|android/i.test(ua) ? "mobile" : /ipad|tablet/i.test(ua) ? "tablet" : "desktop";
  const referrer = req.headers.get("referer")?.slice(0, 500) ?? null;
  await db.insert(schema.analytics_events).values(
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
  return no_content();
}
