import { type PlanResponse } from "@/types/plans";
import { requireWorkspaceRole } from "@/server/auth/session";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { isPlatformAdmin, planOf, usageAll } from "@/server/services/plan";

/** GET /workspaces/:ws/plan — The workspace's plan, its limits and current usage (any member). */
export async function get_plan({ user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "viewer");
  const body: PlanResponse = { plan: planOf(workspace), usage: await usageAll(workspace.id), canChangePlan: isPlatformAdmin(user.email) };
  return json(body);
}
