import { load_snapshot } from "@/server/services/snapshots";
import { find_publication, is_public } from "@/server/services/viewer";
import { is_unlocked, password_required } from "@/server/auth/viewer_access";
import { json, not_found } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/** GET /v/:ws/:slug/search — Find ?q= text across pages (published publications only). */
export async function search_catalog({ req, params, query }: HandlerContext): Promise<Response> {
  const q = (query.get("q") ?? "").trim();
  const row = await find_publication(params.ws, params.slug);
  if (!row || !is_public(row.pub)) throw not_found("Publication");
  if (!is_unlocked(req, row.pub)) throw password_required(row.pub, row.workspace.name);
  if (q.length < 2) return json([]);

  const snapshot = await load_snapshot(row.pub.publishedSnapshotId!);
  const lower = q.toLowerCase();
  const hits: { pageNumber: number; snippet: string }[] = [];
  for (let n = 0; snapshot && n < snapshot.pages.length && hits.length < 50; n++) {
    const i = snapshot.folded[n]?.indexOf(lower) ?? -1;
    if (i < 0) continue;
    const text = snapshot.texts[n];
    const start = Math.max(0, i - 40);
    hits.push({ pageNumber: snapshot.pages[n].pageNumber, snippet: (start > 0 ? "…" : "") + text.slice(start, i + q.length + 60) + "…" });
  }
  return json(hits);
}
