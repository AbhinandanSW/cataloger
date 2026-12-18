import { db, schema } from "@/server/db/client";
import { p, select, to_item } from "@/server/services/products";
import { eq } from "drizzle-orm";
import { require_workspace_role_by_id } from "@/server/auth/session";
import { json, not_found } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /products/:id — One product. */
export async function get_product({ user, params }: AuthedContext): Promise<Response> {
  const [row] = await db
    .select({ ...select, workspaceId: p.workspaceId })
    .from(p)
    .innerJoin(schema.product_feeds, eq(schema.product_feeds.id, p.feedId))
    .where(eq(p.id, params.id));
  if (!row) throw not_found("Product");
  await require_workspace_role_by_id(user.id, row.workspaceId, "viewer", "Product");
  const { workspaceId: _ws, ...rest } = row;
  void _ws;
  return json(to_item(rest));
}
