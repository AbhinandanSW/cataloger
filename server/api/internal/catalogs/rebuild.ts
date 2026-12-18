import { db } from "@/server/db/client";
import { p } from "@/server/services/catalogs";
import { enqueue_job } from "@/server/services/jobs";
import { rebuild_catalog_body } from "@/types/api";
import { eq } from "drizzle-orm";
import { rate_limit } from "@/server/http/rate_limit";
import { bad_request, conflict, json, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_publication, to_detail } from "@/server/services/publications";

/** POST /publications/:id/rebuild — Build the catalog again (fresh products and prices), optionally with a new recipe. */
export async function rebuild_catalog({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await require_publication(user.id, params.id, "editor");
  if (!pub.recipe) throw bad_request("This publication was made from a PDF, not built from the product feed.");
  if (pub.processingStatus === "queued" || pub.processingStatus === "processing") throw conflict("The catalog is being built already.");
  const body = await parse_body(req, rebuild_catalog_body);
  await rate_limit(`catalog-build:${workspace.id}`, 30, 60 * 60_000, "Too many catalogs built in the last hour. Try again later.");

  const [row] = await db
    .update(p)
    .set({ processingStatus: "queued", processingProgress: 0, processingError: null, ...(body.recipe ? { recipe: body.recipe } : {}) })
    .where(eq(p.id, pub.id))
    .returning();
  await enqueue_job("catalog.build", { publicationId: pub.id, rebuild: true }, { maxAttempts: 2, workspaceId: workspace.id });
  return json(await to_detail(row, workspace.slug));
}
