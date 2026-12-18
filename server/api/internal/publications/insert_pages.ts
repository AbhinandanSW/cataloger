import { db } from "@/server/db/client";
import { enqueue_job } from "@/server/services/jobs";
import { add_source, p } from "@/server/services/publications";
import {
    insert_pages_body,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { bad_request, conflict, json, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { allowed_detect_options } from "@/server/services/plan";
import { require_publication, to_detail } from "@/server/services/publications";

/** POST /publications/:id/pages/insert — Add the pages of another PDF after page `after` (0 = first). */
export async function insert_pages({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await require_publication(user.id, params.id, "editor");
  const body = await parse_body(req, insert_pages_body);
  if (pub.processingStatus !== "ready") throw conflict("Wait until the PDF has finished converting.");
  if (body.after > pub.pageCount) throw bad_request(`There are only ${pub.pageCount} pages`);
  const source_id = await add_source(workspace, pub.id, body.uploadKey, user.id);
  const [updated] = await db
    .update(p)
    .set({ processingStatus: "queued", processingProgress: 0, processingError: null })
    .where(eq(p.id, pub.id))
    .returning();
  await enqueue_job("pdf.process", {
    publicationId: pub.id,
    sourceId: source_id,
    insertAfter: body.after,
    ...(allowed_detect_options(workspace, body.autoHotspots) ? { autoHotspots: allowed_detect_options(workspace, body.autoHotspots) } : {}),
  }, { workspaceId: workspace.id });
  return json(await to_detail(updated, workspace.slug), { status: 202 });
}
