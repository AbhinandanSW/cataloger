import { db, schema } from "@/server/db/client";
import { to_response } from "@/server/services/workspaces";
import {
    update_workspace_body,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { require_workspace_role } from "@/server/auth/session";
import { json, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_feature } from "@/server/services/plan";

/** PATCH /workspaces/:ws — Rename / change settings (admin+). Settings are merged, not replaced. */
export async function update_workspace({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace, role } = await require_workspace_role(user.id, params.ws, "admin");
  const body = await parse_body(req, update_workspace_body);
  // Turning on a paid feature needs the plan; clearing it is always allowed.
  if (body.settings?.codeInjection?.trim() && body.settings.codeInjection !== workspace.settings.codeInjection) require_feature(workspace, "customCode");
  if (body.settings?.googleAnalyticsId && body.settings.googleAnalyticsId !== workspace.settings.googleAnalyticsId) require_feature(workspace, "googleAnalytics");

  if (body.name === undefined && body.settings === undefined) return json(to_response(workspace, role));
  const [updated] = await db
    .update(schema.workspaces)
    .set({ name: body.name, settings: body.settings && (body.settingsMode === "replace" ? body.settings : { ...workspace.settings, ...body.settings }) }) // undefined = unchanged
    .where(eq(schema.workspaces.id, workspace.id))
    .returning();

  return json(to_response(updated, role));
}
