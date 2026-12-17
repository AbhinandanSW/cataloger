import { db } from "@/server/db/client";
import { enqueueJob } from "@/server/services/jobs";
import { addSource, p } from "@/server/services/publications";
import {
    replacePdfBody,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { conflict, json, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { allowedDetectOptions } from "@/server/services/plan";
import { requirePublication, toDetail } from "@/server/services/publications";

/**
 * POST /publications/:id/replace-pdf — New PDF, same address. Hotspots stay on the same page
 * numbers; pages beyond the new page count are removed. Readers keep the published version
 * until you publish again.
 */
export async function replace_publication_pdf({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const body = await parseBody(req, replacePdfBody);
  if (pub.processingStatus === "queued" || pub.processingStatus === "processing") throw conflict("The PDF is still being converted.");
  const sourceId = await addSource(workspace, pub.id, body.uploadKey, user.id);
  const [updated] = await db
    .update(p)
    .set({ currentSourceId: sourceId, processingStatus: "queued", processingProgress: 0, processingError: null })
    .where(eq(p.id, pub.id))
    .returning();
  const autoHotspots = allowedDetectOptions(workspace, body.autoHotspots);
  await enqueueJob("pdf.process", { publicationId: pub.id, sourceId, ...(autoHotspots ? { autoHotspots } : {}) });
  return json(await toDetail(updated, workspace.slug), { status: 202 });
}
