import { schema } from "@/server/db/client";
import type { ProductListItem } from "@/types/api";
import { z } from "zod";

export const p = schema.products;

export const search_query = z.object({
  q: z.string().trim().max(200).optional(),
  feed: z.string().optional(),
  active: z.enum(["all", "active", "inactive"]).default("active"),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const select = {
  id: p.id,
  sku: p.sku,
  title: p.title,
  brand: p.brand,
  price: p.price,
  salePrice: p.salePrice,
  images: p.images,
  url: p.url,
  availability: p.availability,
  active: p.active,
  currency: schema.product_feeds.currency,
  feedName: schema.product_feeds.name,
};

export type Row = { images: string[] } & Omit<ProductListItem, "image">;

export const to_item = ({ images, ...r }: Row): ProductListItem => ({ ...r, image: images[0] ?? null });
