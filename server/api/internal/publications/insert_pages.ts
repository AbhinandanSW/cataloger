import { db } from "@/server/db/client";
import { enqueueJob } from "@/server/services/jobs";
import { addSource, p } from "@/server/services/publications";
import {
    insertPagesBody,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { badRequest, conflict, json, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { allowedDetectOptions } from "@/server/services/plan";
import { requirePublication, toDetail } from "@/server/services/publications";

/** POST /publications/:id/pages/insert — Add the pages of another PDF after page `after` (0 = first). */
export async function insert_pages({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const body = await parseBody(req, insertPagesBody);
  if (pub.processingStatus !== "ready") throw conflict("Wait until the PDF has finished converting.");
  if (body.after > pub.pageCount) throw badRequest(`There are only ${pub.pageCount} pages`);
  const sourceId = await addSource(workspace, pub.id, body.uploadKey, user.id);
  const [updated] = await db
    .update(p)
    .set({ processingStatus: "queued", processingProgress: 0, processingError: null })
    .where(eq(p.id, pub.id))
    .returning();
  await enqueueJob("pdf.process", {
    publicationId: pub.id,
    sourceId,
    insertAfter: body.after,
    ...(allowedDetectOptions(workspace, body.autoHotspots) ? { autoHotspots: allowedDetectOptions(workspace, body.autoHotspots) } : {}),
  });
  return json(await toDetail(updated, workspace.slug), { status: 202 });
}
