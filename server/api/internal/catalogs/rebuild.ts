import { db } from "@/server/db/client";
import { p } from "@/server/services/catalogs";
import { enqueueJob } from "@/server/services/jobs";
import { rebuildCatalogBody } from "@/types/api";
import { eq } from "drizzle-orm";
import { rateLimit } from "@/server/http/rate_limit";
import { badRequest, conflict, json, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requirePublication, toDetail } from "@/server/services/publications";

/** POST /publications/:id/rebuild — Build the catalog again (fresh products and prices), optionally with a new recipe. */
export async function rebuild_catalog({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  if (!pub.recipe) throw badRequest("This publication was made from a PDF, not built from the product feed.");
  if (pub.processingStatus === "queued" || pub.processingStatus === "processing") throw conflict("The catalog is being built already.");
  const body = await parseBody(req, rebuildCatalogBody);
  rateLimit(`catalog-build:${workspace.id}`, 30, 60 * 60_000, "Too many catalogs built in the last hour. Try again later.");

  const [row] = await db
    .update(p)
    .set({ processingStatus: "queued", processingProgress: 0, processingError: null, ...(body.recipe ? { recipe: body.recipe } : {}) })
    .where(eq(p.id, pub.id))
    .returning();
  await enqueueJob("catalog.build", { publicationId: pub.id, rebuild: true }, { maxAttempts: 2 });
  return json(await toDetail(row, workspace.slug));
}
