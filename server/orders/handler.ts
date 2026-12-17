import { randomInt } from "node:crypto";
import { and, count, desc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db/client";
import type { OrderItem } from "@/db/schema";
import {
  checkoutCodeBody,
  checkoutVerifyBody,
  placeOrderBody,
  updateOrderBody,
  type CheckoutCodeResponse,
  type CheckoutVerifyResponse,
  type OrderDetail,
  type OrderListResponse,
  type OrderSummary,
  type PlacedOrder,
} from "@/types/api";
import { ORDER_STATUSES, isPublicStatus, type OrderStatus } from "@/types/enums";
import type { Order } from "@/types/models";
import { sendMail } from "@/server/services/mail";
import { hashToken, newSessionToken } from "@/server/services/password";
import { BRAND } from "@/utils/brand";
import { formatPrice } from "@/utils/format";
import { requireWorkspaceRole, requireWorkspaceRoleById } from "../_lib/auth";
import { HttpError, badRequest, containsText, created, json, notFound, parseBody, parseParams } from "../_lib/http";
import { hasFeature } from "../_lib/plan";
import { clientIp, rateLimit } from "../_lib/rateLimit";
import type { AuthedContext, HandlerContext } from "../_lib/router";
import { isUnlocked } from "../_lib/viewerAccess";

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

const CODE_MINUTES = 10;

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
const CODE_TRIES = 5;
const TOKEN_HOURS = 2;
const o = schema.orders;
const codes = schema.checkoutCodes;

/** A published publication that takes orders, with its workspace. */
async function orderablePublication(req: Request, publicationId: string) {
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

// ---- checkout (public) ------------------------------------------------------------

/** POST /v/checkout/code — Email a one-time code to confirm the buyer's address. */
export async function requestCode({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, checkoutCodeBody);
  rateLimit(`checkout-code:${clientIp(req)}`, 8, 10 * 60_000, "Too many codes requested. Wait a few minutes and try again.");
  rateLimit(`checkout-code:${body.email}`, 5, 60 * 60_000, "Too many codes sent to this email. Try again in an hour.");
  const { pub, workspace } = await orderablePublication(req, body.publicationId);

  const testCode = checkoutTestCode();
  const code = testCode ?? String(randomInt(0, 1_000_000)).padStart(6, "0");
  const [row] = await db
    .insert(codes)
    .values({
      publicationId: pub.id,
      email: body.email,
      codeHash: hashToken(`${body.email}:${code}`),
      expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
    })
    .returning({ id: codes.id });

  await sendMail({
    to: body.email,
    subject: `${code} is your code to place your order`,
    text:
      `Your code: ${code}\n\n` +
      `Enter it in "${pub.name}" by ${workspace.name} to confirm your email and place your order. ` +
      `It works for ${CODE_MINUTES} minutes.\n\n` +
      `If you did not ask for this code, you can ignore this email.\n\n— ${BRAND.name}`,
  });
  const res: CheckoutCodeResponse = {
    codeId: row.id,
    email: body.email,
    expiresInMinutes: CODE_MINUTES,
    ...(testCode ? { testCode } : {}),
  };
  return created(res);
}

/** POST /v/checkout/verify — Check the code; the answer is a token for placing orders. */
export async function verifyCode({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, checkoutVerifyBody);
  rateLimit(`checkout-verify:${clientIp(req)}`, 30, 10 * 60_000);
  const [row] = await db.select().from(codes).where(eq(codes.id, body.codeId));
  if (!row || row.verifiedAt || row.expiresAt < new Date()) {
    throw badRequest("This code has expired. Ask for a new one.");
  }
  if (row.attempts >= CODE_TRIES) throw badRequest("Too many wrong codes. Ask for a new one.");
  if (row.codeHash !== hashToken(`${row.email}:${body.code}`)) {
    await db
      .update(codes)
      .set({ attempts: sql`${codes.attempts} + 1` })
      .where(eq(codes.id, row.id));
    const left = CODE_TRIES - row.attempts - 1;
    throw badRequest(
      left > 0 ? `That code is not right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong codes. Ask for a new one.",
    );
  }
  const { token, tokenHash } = newSessionToken();
  const tokenExpiresAt = new Date(Date.now() + TOKEN_HOURS * 3600_000);
  await db.update(codes).set({ verifiedAt: new Date(), tokenHash, tokenExpiresAt }).where(eq(codes.id, row.id));
  const res: CheckoutVerifyResponse = { token, email: row.email, expiresAt: tokenExpiresAt.toISOString() };
  return json(res);
}

/** "CT-7F3K2Q": no 0/O or 1/I, so it can be read out on the phone. */
const ORDER_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const orderNumber = () => "CT-" + Array.from({ length: 6 }, () => ORDER_CHARS[randomInt(0, ORDER_CHARS.length)]).join("");

/** POST /v/orders — Place an order with a verified email. */
export async function place({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, placeOrderBody);
  rateLimit(`order:${clientIp(req)}`, 20, 10 * 60_000);
  const { pub, workspace } = await orderablePublication(req, body.publicationId);

  const [verified] = await db
    .select()
    .from(codes)
    .where(and(eq(codes.tokenHash, hashToken(body.token)), gt(codes.tokenExpiresAt, new Date())));
  if (!verified || verified.publicationId !== pub.id) {
    throw new HttpError(401, "verify_email", "Please confirm your email again to place the order.");
  }

  // Merge repeated SKUs, then price every line from the feed.
  const qtyBySku = new Map<string, number>();
  for (const i of body.items) qtyBySku.set(i.sku, Math.min(99, (qtyBySku.get(i.sku) ?? 0) + i.qty));
  const rows = await db
    .select({ p: schema.products, currency: schema.productFeeds.currency })
    .from(schema.products)
    .innerJoin(schema.productFeeds, eq(schema.productFeeds.id, schema.products.feedId))
    .where(
      and(
        eq(schema.products.workspaceId, workspace.id),
        inArray(schema.products.sku, [...qtyBySku.keys()]),
        eq(schema.products.active, true),
      ),
    );
  const bySku = new Map(rows.map((r) => [r.p.sku, r]));
  const unavailable = [...qtyBySku.keys()].filter((sku) => {
    const r = bySku.get(sku);
    return !r || /out/i.test(r.p.availability ?? "");
  });
  if (unavailable.length) {
    throw new HttpError(409, "unavailable", "Some products are no longer available. Remove them from the cart and try again.", {
      skus: unavailable,
    });
  }

  const items: OrderItem[] = [...qtyBySku].map(([sku, qty]) => {
    const { p } = bySku.get(sku)!;
    const onSale = p.salePrice != null && p.price != null && p.salePrice < p.price;
    return { sku, title: p.title, qty, price: onSale ? p.salePrice : p.price, image: p.images[0] ?? null, url: p.url };
  });
  const currency = rows[0]?.currency || pub.settings.currency || workspace.settings.currency || "EUR";
  const total = Math.round(items.reduce((n, i) => n + (i.price ?? 0) * i.qty, 0) * 100) / 100;

  let order: Order | undefined;
  for (let attempt = 0; !order; attempt++) {
    try {
      [order] = await db
        .insert(o)
        .values({
          number: orderNumber(),
          workspaceId: workspace.id,
          publicationId: pub.id,
          publicationName: pub.name,
          email: verified.email,
          name: body.name || null,
          phone: body.phone || null,
          note: body.note || null,
          items,
          currency,
          total,
        })
        .returning();
    } catch (err) {
      if (attempt >= 3) throw err; // the same order number again: try another one
    }
  }

  const lines = items.map((i) => `  ${i.qty} × ${i.title} (${i.sku})  ${formatPrice((i.price ?? 0) * i.qty, currency)}`).join("\n");
  await sendMail({
    to: order.email,
    subject: `Order ${order.number} received`,
    text:
      `Thank you${order.name ? `, ${order.name}` : ""}! ${workspace.name} has your order ${order.number}.\n\n` +
      `${lines}\n\n  Total  ${formatPrice(total, currency)}\n\n` +
      `${workspace.name} will contact you about payment and delivery.\n\n— ${BRAND.name}`,
  }).catch((err) => console.error("[orders] confirmation email", err)); // the order stands even if mail fails

  const res: PlacedOrder = {
    number: order.number,
    email: order.email,
    total,
    currency,
    itemCount: items.reduce((n, i) => n + i.qty, 0),
  };
  return created(res);
}

// ---- Sales (team + API keys) ---------------------------------------------------------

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

const toDetail = (r: Order): OrderDetail => ({
  ...toSummary(r),
  phone: r.phone,
  note: r.note,
  items: r.items,
  externalId: r.externalId,
  syncedAt: r.syncedAt?.toISOString() ?? null,
  updatedAt: r.updatedAt.toISOString(),
});

const listQuery = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  q: z.string().trim().max(200).optional(),
  /** Only orders not yet copied to another system (for sync jobs). */
  unsynced: z.enum(["1", "true"]).optional(),
  /** From a previous page's nextCursor. */
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

/** GET /workspaces/:ws/orders — Newest first, with counts per status. */
export async function list({ user, params, query }: AuthedContext): Promise<Response> {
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

async function findOrder(userId: string, id: string, minRole: "viewer" | "editor") {
  const [row] = await db.select().from(o).where(eq(o.id, id));
  if (!row) throw notFound("Order");
  await requireWorkspaceRoleById(userId, row.workspaceId, minRole);
  return row;
}

/** GET /orders/:id */
export async function get({ user, params }: AuthedContext): Promise<Response> {
  return json(toDetail(await findOrder(user.id, params.id, "viewer")));
}

/** PATCH /orders/:id — Change the status; record (or clear) the copy in another system. */
export async function update({ req, user, params }: AuthedContext): Promise<Response> {
  const row = await findOrder(user.id, params.id, "editor");
  const body = await parseBody(req, updateOrderBody);
  const [saved] = await db
    .update(o)
    .set({
      ...(body.status ? { status: body.status } : {}),
      ...(body.externalId !== undefined ? { externalId: body.externalId } : {}),
      ...(body.synced !== undefined ? { syncedAt: body.synced ? new Date() : null } : {}),
    })
    .where(eq(o.id, row.id))
    .returning();
  return json(toDetail(saved));
}
