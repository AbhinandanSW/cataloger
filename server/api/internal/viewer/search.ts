import { db, schema } from "@/server/db/client";
import { find_publication, is_public } from "@/server/services/viewer";
import { and, asc, eq } from "drizzle-orm";
import { is_unlocked, password_required } from "@/server/auth/viewer_access";
import { contains_text, json, not_found } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/** GET /v/:ws/:slug/search — Find ?q= text across pages (published publications only). */
export async function search_catalog({ req, params, query }: HandlerContext): Promise<Response> {
  const q = (query.get("q") ?? "").trim();
  const row = await find_publication(params.ws, params.slug);
  if (!row || !is_public(row.pub)) throw not_found("Publication");
  if (!is_unlocked(req, row.pub)) throw password_required(row.pub, row.workspace.name);
  if (q.length < 2) return json([]);

  const hits = await db
    .select({ pageNumber: schema.publication_pages.pageNumber, text: schema.publication_pages.text })
    .from(schema.publication_pages)
    .where(
      and(
        eq(schema.publication_pages.publicationId, row.pub.id),
        contains_text(schema.publication_pages.text, q),
      ),
    )
    .orderBy(asc(schema.publication_pages.pageNumber))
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
