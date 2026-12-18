import { db } from "@/server/db/client";
import { find_order, o, to_detail } from "@/server/services/orders";
import {
    update_order_body,
} from "@/types/api";
import { eq } from "drizzle-orm";
import { json, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** PATCH /orders/:id — Change the status; record (or clear) the copy in another system. */
export async function update_order({ req, user, params }: AuthedContext): Promise<Response> {
  const row = await find_order(user.id, params.id, "editor");
  const body = await parse_body(req, update_order_body);
  const [saved] = await db
    .update(o)
    .set({
      ...(body.status ? { status: body.status } : {}),
      ...(body.externalId !== undefined ? { externalId: body.externalId } : {}),
      ...(body.synced !== undefined ? { syncedAt: body.synced ? new Date() : null } : {}),
    })
    .where(eq(o.id, row.id))
    .returning();
  return json(to_detail(saved));
}
