import { db, schema } from "@/server/db/client";
import type { OrderItem } from "@/server/db/schema";
import { sendMail } from "@/server/services/mail";
import { codes, o, orderablePublication, orderNumber } from "@/server/services/orders";
import { hashToken } from "@/server/services/password";
import {
    placeOrderBody,
    type PlacedOrder,
} from "@/types/api";
import type { Order } from "@/types/models";
import { BRAND } from "@/common/brand";
import { formatPrice } from "@/common/format";
import { and, eq, gt, inArray } from "drizzle-orm";
import { clientIp, rateLimit } from "@/server/http/rate_limit";
import { created, HttpError, parseBody } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/** POST /v/orders — Place an order with a verified email. */
export async function place_order({ req }: HandlerContext): Promise<Response> {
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
