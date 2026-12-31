import { db, schema } from "@/server/db/client";
import {
    resolve_products_body,
    type ProductCard,
} from "@/types/api";
import { and, eq, inArray } from "drizzle-orm";
import { CACHE_PRIVATE } from "@/server/http/cache_headers";
import { json, not_found, parse_body } from "@/server/http/responses";
import { readable_publication } from "@/server/services/viewer";
import type { HandlerContext } from "@/server/http/router";

/** POST /v/products/resolve — SKUs in, live price, stock and photos out. */
export async function resolve_products({ req, user }: HandlerContext): Promise<Response> {
  const body = await parse_body(req, resolve_products_body);
  const pub = (await readable_publication(req, body.publicationId, user?.id))?.pub;
  if (!pub) throw not_found("Publication");

  const rows = await db
    .select({ p: schema.products, currency: schema.product_feeds.currency })
    .from(schema.products)
    .innerJoin(schema.product_feeds, eq(schema.product_feeds.id, schema.products.feedId))
    .where(
      and(
        eq(schema.products.workspaceId, pub.workspaceId),
        inArray(schema.products.sku, body.skus),
        eq(schema.products.active, true),
      ),
    );

  const by_sku = new Map(rows.map((r) => [r.p.sku, r]));
  const cards: ProductCard[] = body.skus.flatMap((sku) => {
    const r = by_sku.get(sku);
    if (!r) return [];
    return [
      {
        sku,
        title: r.p.title,
        description: r.p.description,
        price: r.p.price,
        salePrice: r.p.salePrice,
        currency: r.currency,
        url: r.p.url,
        images: r.p.images,
        availability: r.p.availability,
      },
    ];
  });
  return json(cards, { headers: { "Cache-Control": CACHE_PRIVATE } });
}
