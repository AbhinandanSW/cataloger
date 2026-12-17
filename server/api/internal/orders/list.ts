import { db } from "@/server/db/client";
import { listQuery, o, toSummary } from "@/server/services/orders";
import {
    type OrderListResponse,
} from "@/types/api";
import { ORDER_STATUSES, type OrderStatus } from "@/types/enums";
import { and, count, desc, eq, isNull, lt, or } from "drizzle-orm";
import { requireWorkspaceRole } from "@/server/auth/session";
import { containsText, json, parseParams } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /workspaces/:ws/orders — Newest first, with counts per status. */
export async function list_orders({ user, params, query }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "viewer");
  const q = parseParams(Object.fromEntries(query), listQuery);

  const filters = [eq(o.workspaceId, workspace.id)];
  if (q.status) filters.push(eq(o.status, q.status));
  if (q.unsynced) filters.push(isNull(o.syncedAt));
  if (q.q) filters.push(or(containsText(o.number, q.q), containsText(o.email, q.q), containsText(o.name, q.q))!);
  if (q.cursor) {
    const [at, id] = q.cursor.split("_");
    const when = new Date(at);
    if (!Number.isNaN(when.getTime())) filters.push(or(lt(o.createdAt, when), and(eq(o.createdAt, when), lt(o.id, id ?? "")))!);
  }

  const [rows, totals] = await Promise.all([
    db
      .select()
      .from(o)
      .where(and(...filters))
      .orderBy(desc(o.createdAt), desc(o.id))
      .limit(q.limit + 1),
    db.select({ status: o.status, n: count() }).from(o).where(eq(o.workspaceId, workspace.id)).groupBy(o.status),
  ]);
  const page = rows.slice(0, q.limit);
  const last = page.at(-1);
  const counts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as Record<OrderStatus, number>;
  for (const t of totals) counts[t.status] = Number(t.n);
  const res: OrderListResponse = {
    items: page.map(toSummary),
    nextCursor: rows.length > q.limit && last ? `${last.createdAt.toISOString()}_${last.id}` : null,
    counts,
  };
  return json(res);
}
