import { db } from "@/server/db/client";
import { p } from "@/server/services/publications";
import { deletePrefix } from "@/server/services/storage";
import { eq } from "drizzle-orm";
import { noContent } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requirePublication } from "@/server/services/publications";

/** DELETE /publications/:id — Delete publication, pages and files. */
export async function delete_publication({ user, params }: AuthedContext): Promise<Response> {
  const { pub } = await requirePublication(user.id, params.id, "editor");
  await db.delete(p).where(eq(p.id, pub.id));
  await Promise.all([deletePrefix(`pages/${pub.id}`), deletePrefix(`pdfs/${pub.id}`)]);
  return noContent();
}
