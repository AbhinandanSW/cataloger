import { db } from "@/server/db/client";
import { enqueue_job } from "@/server/services/jobs";
import { add_source, p } from "@/server/services/publications";
import {
    replace_pdf_body,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { conflict, json, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { allowed_detect_options } from "@/server/services/plan";
import { require_publication, to_detail } from "@/server/services/publications";

/**
 * POST /publications/:id/replace-pdf — New PDF, same address. Hotspots stay on the same page
 * numbers; pages beyond the new page count are removed. Readers keep the published version
 * until you publish again.
 */
export async function replace_publication_pdf({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await require_publication(user.id, params.id, "editor");
  const body = await parse_body(req, replace_pdf_body);
  if (pub.processingStatus === "queued" || pub.processingStatus === "processing") throw conflict("The PDF is still being converted.");
  const source_id = await add_source(workspace, pub.id, body.uploadKey, user.id);
  const [updated] = await db
    .update(p)
    .set({ currentSourceId: source_id, processingStatus: "queued", processingProgress: 0, processingError: null })
    .where(eq(p.id, pub.id))
    .returning();
  const auto_hotspots = allowed_detect_options(workspace, body.autoHotspots);
  await enqueue_job("pdf.process", { publicationId: pub.id, sourceId: source_id, ...(auto_hotspots ? { autoHotspots: auto_hotspots } : {}) }, { workspaceId: workspace.id });
  return json(await to_detail(updated, workspace.slug), { status: 202 });
}
