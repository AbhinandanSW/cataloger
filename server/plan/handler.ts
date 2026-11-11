import { eq } from "drizzle-orm";
import { db, schema } from "@/db/client";
import { updatePlanBody, type PlanResponse } from "@/types/plans";
import { requireWorkspaceRole } from "../_lib/auth";
import { json, notFound, parseBody } from "../_lib/http";
import { isPlatformAdmin, planOf, usageAll } from "../_lib/plan";
import type { AuthedContext } from "../_lib/router";

/** GET /workspaces/:ws/plan — The workspace's plan, its limits and current usage (any member). */
export async function get({ user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "viewer");
  const body: PlanResponse = { plan: planOf(workspace), usage: await usageAll(workspace.id), canChangePlan: isPlatformAdmin(user.email) };
  return json(body);
}

/**
 * PUT /workspaces/:ws/plan — Set the plan and any per-workspace overrides (replaces them).
 * Platform admins only (PLATFORM_ADMIN_EMAILS); others get 404. Lowering a limit below current
 * usage is allowed: nothing is taken away, new additions are refused until usage is under it.
 */
export async function update({ req, user, params }: AuthedContext): Promise<Response> {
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
