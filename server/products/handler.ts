import { and, desc, eq, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db/client";
import type { ProductListItem } from "@/types/api";
import { requireWorkspaceRole, requireWorkspaceRoleById } from "../_lib/auth";
import { containsText, json, notFound, parseParams } from "../_lib/http";
import type { AuthedContext } from "../_lib/router";

const p = schema.products;

const searchQuery = z.object({
  q: z.string().trim().max(200).optional(),
  feed: z.string().optional(),
  active: z.enum(["all", "active", "inactive"]).default("active"),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

const select = {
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

type Row = { images: string[] } & Omit<ProductListItem, "image">;
const toItem = ({ images, ...r }: Row): ProductListItem => ({ ...r, image: images[0] ?? null });

/** GET /workspaces/:ws/products — Search by ?q= (title or SKU) for the products page and the editor's picker. */
export async function search({ user, params, query }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "viewer");
  const q = parseParams(Object.fromEntries(query), searchQuery);

  const where: SQL[] = [eq(p.workspaceId, workspace.id)];
  if (q.feed) where.push(eq(p.feedId, q.feed));
  if (q.active !== "all") where.push(eq(p.active, q.active === "active"));
  if (q.q) where.push(or(eq(p.sku, q.q), containsText(p.sku, q.q), containsText(p.title, q.q))!);

  const rows = await db
    .select(select)
    .from(p)
    .innerJoin(schema.productFeeds, eq(schema.productFeeds.id, p.feedId))
    .where(and(...where))
    .orderBy(desc(eq(p.sku, q.q ?? "")), p.title) // exact SKU match first
    .limit(q.limit);
  return json(rows.map(toItem));
}

/** GET /products/:id — One product. */
export async function get({ user, params }: AuthedContext): Promise<Response> {
  const [row] = await db
    .select({ ...select, workspaceId: p.workspaceId })
    .from(p)
    .innerJoin(schema.productFeeds, eq(schema.productFeeds.id, p.feedId))
    .where(eq(p.id, params.id));
  if (!row) throw notFound("Product");
  await requireWorkspaceRoleById(user.id, row.workspaceId, "viewer", "Product");
  const { workspaceId: _ws, ...rest } = row;
  void _ws;
  return json(toItem(rest));
}
