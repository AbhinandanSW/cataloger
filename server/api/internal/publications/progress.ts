import {
    type ProgressResponse,
} from "@/types/api";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_publication } from "@/server/services/publications";

/** GET /publications/:id/progress — Conversion status + pages done (polled by the UI). */
export async function get_publication_progress({ user, params }: AuthedContext): Promise<Response> {
  const { pub } = await require_publication(user.id, params.id, "viewer");
  const body: ProgressResponse = {
    processingStatus: pub.processingStatus,
    processingProgress: pub.processingProgress,
    processingError: pub.processingError,
    pageCount: pub.pageCount,
  };
  return json(body);
}
