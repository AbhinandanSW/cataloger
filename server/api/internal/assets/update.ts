import { db } from "@/server/db/client";
import { a, require_asset, to_item } from "@/server/services/assets";
import { update_asset_body } from "@/types/api";
import { eq } from "drizzle-orm";
import { json, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** PATCH /assets/:id — Rename. */
export async function update_asset({ req, user, params }: AuthedContext): Promise<Response> {
  const row = await require_asset(user.id, params.id, "editor");
  const body = await parse_body(req, update_asset_body);
  const [updated] = await db.update(a).set({ fileName: body.fileName }).where(eq(a.id, row.id)).returning();
  return json(to_item(updated));
}
