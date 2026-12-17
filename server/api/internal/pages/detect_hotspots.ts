import { enqueueJob } from "@/server/services/jobs";
import { toJob } from "@/server/services/pages";
import { detectHotspotsBody } from "@/types/api";
import { badRequest, conflict, json, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { allowedDetectOptions, requireFeature } from "@/server/services/plan";
import { requirePublication } from "@/server/services/publications";

/**
 * POST /publications/:id/hotspots/detect — Auto-hotspotting: queue a job that adds link and
 * product hotspots found in the PDF (links, printed URLs, product feed matches). Returns the job.
 */
export async function detect_hotspots({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const body = await parseBody(req, detectHotspotsBody);
  if (pub.processingStatus !== "ready") throw conflict("Wait until the PDF has finished converting.");
  requireFeature(workspace, "autoHotspots");
  const options = allowedDetectOptions(workspace, body)!;
  if (!options.links && !options.urls && !options.products) throw badRequest("Pick at least one thing to detect.");
  const job = await enqueueJob("hotspots.detect", { publicationId: pub.id, options }, { maxAttempts: 1 });
  return json(toJob(job), { status: 202 });
}
