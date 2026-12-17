import { db, schema } from "@/server/db/client";
import { p, select, toItem } from "@/server/services/products";
import { eq } from "drizzle-orm";
import { requireWorkspaceRoleById } from "@/server/auth/session";
import { json, notFound } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /products/:id — One product. */
export async function get_product({ user, params }: AuthedContext): Promise<Response> {
  const [row] = await db
    .select({ ...select, workspaceId: p.workspaceId })
    .from(p)
    .innerJoin(schema.productFeeds, eq(schema.productFeeds.id, p.feedId))
    .where(eq(p.id, params.id));
  if (!row) throw notFound("Product");
  await requireWorkspaceRoleById(user.id, row.workspaceId, "viewer", "Product");
  const { workspaceId: _ws, ...rest } = row;
  void _ws;
  return json(toItem(rest));
}
