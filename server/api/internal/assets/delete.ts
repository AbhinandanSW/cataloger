import { db } from "@/server/db/client";
import { a, folder, requireAsset, usage } from "@/server/services/assets";
import { deletePrefix } from "@/server/services/storage";
import { eq } from "drizzle-orm";
import { conflict, noContent } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** DELETE /assets/:id — Delete, unless a publication (draft or any published version) still uses it. */
export async function delete_asset({ user, params }: AuthedContext): Promise<Response> {
  const row = await requireAsset(user.id, params.id, "editor");
  const usedBy = await usage(row.id);
  if (usedBy.length) {
    throw conflict(`Still used in ${usedBy.slice(0, 3).join(", ")}${usedBy.length > 3 ? ` and ${usedBy.length - 3} more` : ""}. Remove it from those hotspots first.`, {
      publications: usedBy,
    });
  }
  await db.delete(a).where(eq(a.id, row.id));
  await deletePrefix(folder(row));
  return noContent();
}
