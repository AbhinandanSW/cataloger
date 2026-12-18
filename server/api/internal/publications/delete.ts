import { db } from "@/server/db/client";
import { p } from "@/server/services/publications";
import { delete_prefix } from "@/server/services/storage";
import { eq } from "drizzle-orm";
import { no_content } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_publication } from "@/server/services/publications";

/** DELETE /publications/:id — Delete publication, pages and files. */
export async function delete_publication({ user, params }: AuthedContext): Promise<Response> {
  const { pub } = await require_publication(user.id, params.id, "editor");
  await db.delete(p).where(eq(p.id, pub.id));
  await Promise.all([delete_prefix(`pages/${pub.id}`), delete_prefix(`pdfs/${pub.id}`)]);
  return no_content();
}
