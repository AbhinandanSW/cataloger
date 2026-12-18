import { db, schema } from "@/server/db/client";
import {
    viewer_events_body,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { no_content, parse_body } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";
import { client_ip, count_hit } from "@/server/http/rate_limit";

/** Beacon batches per reader address per minute; more are dropped quietly. */
const MAX_BATCHES_PER_MINUTE = 120;

/** POST /v/events — Batched reader analytics events. A flood from one address is dropped, never refused. */
export async function track_events({ req }: HandlerContext): Promise<Response> {
  const body = await parse_body(req, viewer_events_body);
  if ((await count_hit(`events:${client_ip(req)}`, 60_000)) > MAX_BATCHES_PER_MINUTE) return no_content();
  const [pub] = await db
    .select({ id: schema.publications.id })
    .from(schema.publications)
    .where(eq(schema.publications.id, body.publicationId));
  if (!pub) return no_content(); // ignore silently; analytics must never break reading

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
