import { db, schema } from "@/server/db/client";
import { findPublication, isPublic } from "@/server/services/viewer";
import { and, asc, eq } from "drizzle-orm";
import { isUnlocked, passwordRequired } from "@/server/auth/viewer_access";
import { containsText, json, notFound } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/** GET /v/:ws/:slug/search — Find ?q= text across pages (published publications only). */
export async function search_catalog({ req, params, query }: HandlerContext): Promise<Response> {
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
