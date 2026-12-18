import { enqueue_job } from "@/server/services/jobs";
import { to_job } from "@/server/services/pages";
import { detect_hotspots_body } from "@/types/api";
import { bad_request, conflict, json, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { allowed_detect_options, require_feature } from "@/server/services/plan";
import { require_publication } from "@/server/services/publications";

/**
 * POST /publications/:id/hotspots/detect — Auto-hotspotting: queue a job that adds link and
 * product hotspots found in the PDF (links, printed URLs, product feed matches). Returns the job.
 */
export async function detect_hotspots({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await require_publication(user.id, params.id, "editor");
  const body = await parse_body(req, detect_hotspots_body);
  if (pub.processingStatus !== "ready") throw conflict("Wait until the PDF has finished converting.");
  require_feature(workspace, "autoHotspots");
  const options = allowed_detect_options(workspace, body)!;
  if (!options.links && !options.urls && !options.products) throw bad_request("Pick at least one thing to detect.");
  const job = await enqueue_job("hotspots.detect", { publicationId: pub.id, options }, { maxAttempts: 1, workspaceId: workspace.id });
  return json(to_job(job), { status: 202 });
}
