import { db, schema } from "@/server/db/client";
import { toResponse } from "@/server/services/workspaces";
import {
    updateWorkspaceBody,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { requireWorkspaceRole } from "@/server/auth/session";
import { json, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requireFeature } from "@/server/services/plan";

/** PATCH /workspaces/:ws — Rename / change settings (admin+). Settings are merged, not replaced. */
export async function update_workspace({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace, role } = await requireWorkspaceRole(user.id, params.ws, "admin");
  const body = await parseBody(req, updateWorkspaceBody);
  // Turning on a paid feature needs the plan; clearing it is always allowed.
  if (body.settings?.codeInjection?.trim() && body.settings.codeInjection !== workspace.settings.codeInjection) requireFeature(workspace, "customCode");
  if (body.settings?.googleAnalyticsId && body.settings.googleAnalyticsId !== workspace.settings.googleAnalyticsId) requireFeature(workspace, "googleAnalytics");

  if (body.name === undefined && body.settings === undefined) return json(toResponse(workspace, role));
  const [updated] = await db
    .update(schema.workspaces)
    .set({ name: body.name, settings: body.settings && (body.settingsMode === "replace" ? body.settings : { ...workspace.settings, ...body.settings }) }) // undefined = unchanged
    .where(eq(schema.workspaces.id, workspace.id))
    .returning();

  return json(toResponse(updated, role));
}
