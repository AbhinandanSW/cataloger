import { db, schema } from "@/server/db/client";
import {
    viewerEventsBody,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { noContent, parseBody } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/** POST /v/events — Batched reader analytics events. */
export async function track_events({ req }: HandlerContext): Promise<Response> {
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
