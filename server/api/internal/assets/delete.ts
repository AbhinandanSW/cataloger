import { db } from "@/server/db/client";
import { a, folder, require_asset, usage } from "@/server/services/assets";
import { delete_prefix } from "@/server/services/storage";
import { eq } from "drizzle-orm";
import { conflict, no_content } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** DELETE /assets/:id — Delete, unless a publication (draft or any published version) still uses it. */
export async function delete_asset({ user, params }: AuthedContext): Promise<Response> {
  const row = await require_asset(user.id, params.id, "editor");
  const used_by = await usage(row.id);
  if (used_by.length) {
    throw conflict(`Still used in ${used_by.slice(0, 3).join(", ")}${used_by.length > 3 ? ` and ${used_by.length - 3} more` : ""}. Remove it from those hotspots first.`, {
      publications: used_by,
    });
  }
  await db.delete(a).where(eq(a.id, row.id));
  await delete_prefix(folder(row));
  return no_content();
}
