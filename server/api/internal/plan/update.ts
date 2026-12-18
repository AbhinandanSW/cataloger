import { db, schema } from "@/server/db/client";
import { update_plan_body, type PlanResponse } from "@/types/plans";
import { eq } from "drizzle-orm";
import { json, not_found, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { is_platform_admin, plan_of, usage_all } from "@/server/services/plan";


/**
 * PUT /workspaces/:ws/plan — Set the plan and any per-workspace overrides (replaces them).
 * Platform admins only (PLATFORM_ADMIN_EMAILS); others get 404. Lowering a limit below current
 * usage is allowed: nothing is taken away, new additions are refused until usage is under it.
 */
export async function update_plan({ req, user, params }: AuthedContext): Promise<Response> {
  if (!is_platform_admin(user.email)) throw not_found("Workspace");
  const body = await parse_body(req, update_plan_body);
  const [workspace] = await db
    .update(schema.workspaces)
    .set({ plan: body.plan, planOverrides: body.overrides ?? {} })
    .where(eq(schema.workspaces.slug, params.ws))
    .returning();
  if (!workspace) throw not_found("Workspace");
  const res: PlanResponse = { plan: plan_of(workspace), usage: await usage_all(workspace.id), canChangePlan: true };
  return json(res);
}
