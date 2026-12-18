import { db } from "@/server/db/client";
import { k } from "@/server/services/api_keys";
import { and, eq, isNull } from "drizzle-orm";
import { require_workspace_role_by_id } from "@/server/auth/session";
import { no_content, not_found } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** DELETE /api-keys/:id — Revoke. The key stops working at once; the record stays for the log. */
export async function revoke_api_key({ user, params }: AuthedContext): Promise<Response> {
  const [row] = await db.select({ workspaceId: k.workspaceId }).from(k).where(eq(k.id, params.id));
  if (!row) throw not_found("API key");
  await require_workspace_role_by_id(user.id, row.workspaceId, "admin", "API key");
  await db.update(k).set({ revokedAt: new Date() }).where(and(eq(k.id, params.id), isNull(k.revokedAt)));
  return no_content();
}
