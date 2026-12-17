import { db, schema } from "@/server/db/client";
import {
    resolveProductsBody,
    type ProductCard,
} from "@/types/api";
import { and, eq, inArray } from "drizzle-orm";
import { json, notFound, parseBody } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/** POST /v/products/resolve — SKUs in, live price, stock and photos out. */
export async function resolve_products({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, resolveProductsBody);
  const [pub] = await db
    .select({ workspaceId: schema.publications.workspaceId })
    .from(schema.publications)
    .where(eq(schema.publications.id, body.publicationId));
  if (!pub) throw notFound("Publication");

  const rows = await db
    .select({ p: schema.products, currency: schema.productFeeds.currency })
    .from(schema.products)
    .innerJoin(schema.productFeeds, eq(schema.productFeeds.id, schema.products.feedId))
    .where(
      and(
        eq(schema.products.workspaceId, pub.workspaceId),
        inArray(schema.products.sku, body.skus),
        eq(schema.products.active, true),
      ),
    );

  const bySku = new Map(rows.map((r) => [r.p.sku, r]));
  const cards: ProductCard[] = body.skus.flatMap((sku) => {
    const r = bySku.get(sku);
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
  return json(cards, { headers: { "Cache-Control": "public, max-age=300" } });
}
