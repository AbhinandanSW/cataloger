import { type PlanResponse } from "@/types/plans";
import { require_workspace_role } from "@/server/auth/session";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { is_platform_admin, plan_of, usage_all } from "@/server/services/plan";

/** GET /workspaces/:ws/plan — The workspace's plan, its limits and current usage (any member). */
export async function get_plan({ user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "viewer");
  const body: PlanResponse = { plan: plan_of(workspace), usage: await usage_all(workspace.id), canChangePlan: is_platform_admin(user.email) };
  return json(body);
}
