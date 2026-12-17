import { db } from "@/server/db/client";
import { a, requireAsset, toItem } from "@/server/services/assets";
import { updateAssetBody } from "@/types/api";
import { eq } from "drizzle-orm";
import { json, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** PATCH /assets/:id — Rename. */
export async function update_asset({ req, user, params }: AuthedContext): Promise<Response> {
  const row = await requireAsset(user.id, params.id, "editor");
  const body = await parseBody(req, updateAssetBody);
  const [updated] = await db.update(a).set({ fileName: body.fileName }).where(eq(a.id, row.id)).returning();
  return json(toItem(updated));
}
