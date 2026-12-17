import { db, schema } from "@/server/db/client";
import { updatePlanBody, type PlanResponse } from "@/types/plans";
import { eq } from "drizzle-orm";
import { json, notFound, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { isPlatformAdmin, planOf, usageAll } from "@/server/services/plan";


/**
 * PUT /workspaces/:ws/plan — Set the plan and any per-workspace overrides (replaces them).
 * Platform admins only (PLATFORM_ADMIN_EMAILS); others get 404. Lowering a limit below current
 * usage is allowed: nothing is taken away, new additions are refused until usage is under it.
 */
export async function update_plan({ req, user, params }: AuthedContext): Promise<Response> {
  if (!isPlatformAdmin(user.email)) throw notFound("Workspace");
  const body = await parseBody(req, updatePlanBody);
  const [workspace] = await db
    .update(schema.workspaces)
    .set({ plan: body.plan, planOverrides: body.overrides ?? {} })
    .where(eq(schema.workspaces.slug, params.ws))
    .returning();
  if (!workspace) throw notFound("Workspace");
  const res: PlanResponse = { plan: planOf(workspace), usage: await usageAll(workspace.id), canChangePlan: true };
  return json(res);
}
