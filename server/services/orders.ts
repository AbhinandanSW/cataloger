import { db, schema } from "@/server/db/client";
import {
    type OrderDetail,
    type OrderSummary,
} from "@/types/api";
import { ORDER_STATUSES, isPublicStatus } from "@/types/enums";
import type { Order } from "@/types/models";
import { eq } from "drizzle-orm";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { requireWorkspaceRoleById } from "@/server/auth/session";
import { isUnlocked } from "@/server/auth/viewer_access";
import { HttpError, notFound } from "@/server/http/responses";
import { hasFeature } from "./plan";

/**
 * Orders from the reader's built-in cart, and the studio's Sales section.
 *
 * Checkout, for anyone with the link (public):
 *   1. POST /v/checkout/code    { publicationId, email }   -> emails a 6-digit code
 *   2. POST /v/checkout/verify  { codeId, code }           -> checkout token (2 hours)
 *   3. POST /v/orders           { publicationId, token, items: [{ sku, qty }], name?, phone?, note? }
 * Prices and titles are read from the product feed when the order is placed; the browser
 * only sends SKUs and quantities.
 *
 * Sales, for the team (and API keys, to copy orders to a shop, ERP or CRM):
 *   GET   /workspaces/:ws/orders   ?status=&q=&unsynced=1&cursor=
 *   GET   /orders/:id
 *   PATCH /orders/:id              { status?, externalId?, synced? }
 */

export const CODE_MINUTES = 10;

/**
 * A fixed checkout code for testing, so no inbox is needed: CHECKOUT_TEST_CODE (6 digits), or
 * 123456 when running locally with nothing to send email (embedded database, no SMTP_HOST or
 * RESEND_API_KEY). Never on Vercel. The email is still written as usual.
 */
export function checkoutTestCode(): string | null {
  if (process.env.VERCEL) return null;
  const set = process.env.CHECKOUT_TEST_CODE?.trim();
  if (set) return /^\d{6}$/.test(set) ? set : null;
  const local = !process.env.DATABASE_URL && !process.env.SMTP_HOST && !process.env.RESEND_API_KEY;
  return local && process.env.NODE_ENV !== "test" ? "123456" : null;
}

export const CODE_TRIES = 5;

export const TOKEN_HOURS = 2;

export const o = schema.orders;

export const codes = schema.checkoutCodes;

/** A published publication that takes orders, with its workspace. */
export async function orderablePublication(req: Request, publicationId: string) {
  const [row] = await db
    .select({ pub: schema.publications, workspace: schema.workspaces })
    .from(schema.publications)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.publications.workspaceId))
    .where(eq(schema.publications.id, publicationId));
  if (!row || !isPublicStatus(row.pub.status) || !row.pub.publishedSnapshotId || !isUnlocked(req, row.pub)) {
    throw notFound("Publication");
  }
  const settings = { ...row.workspace.settings, ...row.pub.settings };
  if (!hasFeature(row.workspace, "products") || settings.orders === false) {
    throw new HttpError(403, "orders_off", "This catalog does not take orders online. Contact the shop to order.");
  }
  return row;
}

/** "CT-7F3K2Q": no 0/O or 1/I, so it can be read out on the phone. */
export const ORDER_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export const orderNumber = () => "CT-" + Array.from({ length: 6 }, () => ORDER_CHARS[randomInt(0, ORDER_CHARS.length)]).join("");

// ---- Sales (team + API keys) ---------------------------------------------------------
export 
const toSummary = (r: Order): OrderSummary => ({
  id: r.id,
  number: r.number,
  status: r.status,
  email: r.email,
  name: r.name,
  publicationId: r.publicationId,
  publicationName: r.publicationName,
  itemCount: r.items.reduce((n, i) => n + i.qty, 0),
  currency: r.currency,
  total: r.total,
  createdAt: r.createdAt.toISOString(),
});

export const toDetail = (r: Order): OrderDetail => ({
  ...toSummary(r),
  phone: r.phone,
  note: r.note,
  items: r.items,
  externalId: r.externalId,
  syncedAt: r.syncedAt?.toISOString() ?? null,
  updatedAt: r.updatedAt.toISOString(),
});

export const listQuery = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  q: z.string().trim().max(200).optional(),
  /** Only orders not yet copied to another system (for sync jobs). */
  unsynced: z.enum(["1", "true"]).optional(),
  /** From a previous page's nextCursor. */
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export async function findOrder(userId: string, id: string, minRole: "viewer" | "editor") {
  const [row] = await db.select().from(o).where(eq(o.id, id));
  if (!row) throw notFound("Order");
  await requireWorkspaceRoleById(userId, row.workspaceId, minRole);
  return row;
}
