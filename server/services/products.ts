import { schema } from "@/server/db/client";
import type { ProductListItem } from "@/types/api";
import { z } from "zod";

export const p = schema.products;

export const searchQuery = z.object({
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
  currency: schema.productFeeds.currency,
  feedName: schema.productFeeds.name,
};

export type Row = { images: string[] } & Omit<ProductListItem, "image">;

export const toItem = ({ images, ...r }: Row): ProductListItem => ({ ...r, image: images[0] ?? null });
