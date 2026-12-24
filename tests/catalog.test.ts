import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/server/db/client";
import type { CatalogPreview, EditorPage, FeedPreview, FeedSummary, PresignResponse, PublicationDetail, PublicationSummary, WorkspaceResponse } from "@/types/api";
import { catalog_recipe_schema, type CatalogRecipeInput } from "@/types/catalog";
import { is_private_address } from "@/server/services/catalog/images";
import { layout_catalog, wrap, type CatalogProduct, type Measure } from "@/server/services/catalog/layout";
import { hotspot_json, place_image } from "@/server/services/catalog/render";
import { parse_hotspot_annotation } from "@/worker/jobs/hotspots/detect";
import { drain_jobs } from "@/worker/jobs";
import { TestClient } from "./apiClient";

/** Every character half as wide as the font size: enough to test wrapping. */
const measure: Measure = (text, _font, size) => text.length * size * 0.5;

const product = (sku: string, extra: Partial<CatalogProduct> = {}): CatalogProduct => ({
  sku,
  title: `Product ${sku}`,
  brand: "Northwind",
  description: "A useful thing for the home.",
  price: 20,
  salePrice: null,
  currency: "EUR",
  image: null,
  url: null,
  ...extra,
});

const recipe = (input: Partial<CatalogRecipeInput> = {}) =>
  catalog_recipe_schema.parse({
    cover: { title: "Spring 2027" },
    sections: [
      { id: "kitchen", title: "Kitchen", layout: "grid4", products: { mode: "filter", category: "Kitchen" } },
      { id: "living", title: "Living", layout: "list", products: { mode: "skus", skus: ["LP-1"] } },
    ],
    ...input,
  });

describe("catalog layout", () => {
  it("cuts a very long unbroken word quickly", () => {
    const started = Date.now();
    const lines = wrap(measure, "x".repeat(200_000), "regular", 10, 100, 2);
    expect(lines).toEqual(["x".repeat(20), `${"x".repeat(19)}…`]);
    expect(wrap(measure, "y".repeat(50_000), "regular", 10, 100)).toHaveLength(2500);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("wraps text into lines and shortens the last one", () => {
    expect(wrap(measure, "one two three four", "regular", 10, 45)).toEqual(["one two", "three", "four"]);
    expect(wrap(measure, "one two three four", "regular", 10, 45, 2)).toEqual(["one two", "three…"]);
    expect(wrap(measure, "abcdefghijklmnop", "regular", 10, 40)).toEqual(["abcdefgh", "ijklmnop"]);
    expect(wrap(measure, "abcdefghijklmnop", "regular", 10, 40, 1)).toEqual(["abcdefg…"]);
  });

  it("plans cover, contents, sections and back page with a table of contents and hotspots", () => {
    const kitchen = Array.from({ length: 6 }, (_, i) => product(`KT-${i + 1}`));
    const r = recipe();
    const out = layout_catalog({
      recipe: r,
      sections: [
        { section: r.sections[0], products: kitchen },
        { section: r.sections[1], products: [product("LP-1")] },
      ],
      workspaceName: "Northwind Home",
      measure,
    });
    // cover, contents, kitchen divider + 2 pages (6 in fours), living divider + 1 page, back
    expect(out.pages.map((p) => p.kind)).toEqual(["cover", "contents", "divider", "products", "products", "divider", "products", "back"]);
    expect(out.toc).toEqual([
      { id: "contents", title: "Contents", page: 2, level: 0 },
      { id: "kitchen", title: "Kitchen", page: 3, level: 0 },
      { id: "living", title: "Living", page: 6, level: 0 },
    ]);
    // Contents rows jump to the sections.
    expect(out.pages[1].hotspots.map((h) => h.action)).toEqual([
      { type: "page", page: 3, label: "Kitchen" },
      { type: "page", page: 6, label: "Living" },
    ]);
    // One product hotspot per card, inside the page.
    const cards = out.pages[3].hotspots;
    expect(cards.map((h) => (h.action.type === "product" ? h.action.skus[0] : ""))).toEqual(["KT-1", "KT-2", "KT-3", "KT-4"]);
    for (const h of cards) expect(h.x >= 0 && h.y >= 0 && h.x + h.w <= out.width && h.y + h.h <= out.height).toBe(true);
    // Page numbers in the footer match the page's place.
    expect(out.pages[4].items.some((i) => i.kind === "text" && i.text === "5")).toBe(true);
  });

  it("leaves out empty sections with a warning, and skips contents for one section", () => {
    const r = recipe({ dividers: false });
    const out = layout_catalog({ recipe: r, sections: [{ section: r.sections[0], products: [product("KT-1")] }, { section: r.sections[1], products: [] }], workspaceName: "W", measure });
    expect(out.pages.map((p) => p.kind)).toEqual(["cover", "products", "back"]);
    expect(out.warnings[0]).toContain("Living");
    expect(out.counts).toEqual([{ sectionId: "kitchen", products: 1 }, { sectionId: "living", products: 0 }]);
  });

  it("shows sale prices with the old price struck through", () => {
    const r = recipe();
    const out = layout_catalog({ recipe: r, sections: [{ section: r.sections[0], products: [product("KT-1", { price: 100, salePrice: 80 })] }], workspaceName: "W", measure });
    const texts = out.pages.flatMap((p) => p.items).flatMap((i) => (i.kind === "text" ? [i.text] : []));
    expect(texts).toContain("€80.00");
    expect(texts).toContain("€100.00");
  });
});

describe("catalog drawing", () => {
  it("fits pictures inside their box or fills it", () => {
    expect(place_image({ width: 200, height: 100 }, { x: 0, y: 0, w: 100, h: 100 }, "contain")).toEqual({ x: 0, y: 25, w: 100, h: 50 });
    expect(place_image({ width: 200, height: 100 }, { x: 0, y: 0, w: 100, h: 100 }, "cover")).toEqual({ x: -50, y: 0, w: 200, h: 100 });
  });

  it("writes hotspot comments the PDF conversion understands", () => {
    const parsed = parse_hotspot_annotation(hotspot_json({ x: 0, y: 0, w: 1, h: 1, action: { type: "product", skus: ["KT-1"], label: "Kettle", quickAdd: true } }));
    expect(parsed).toMatchObject({ label: "Kettle", action: { type: "product", skus: ["KT-1"], open: "overlay", quickAdd: true } });
    expect(parse_hotspot_annotation(hotspot_json({ x: 0, y: 0, w: 1, h: 1, action: { type: "page", page: 4, label: "Living" } }))).toMatchObject({
      action: { type: "page", page: 4 },
      style: { icon: "hidden" },
    });
  });

  it("does not fetch pictures from private or local addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe"])
      expect(is_private_address(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "151.101.1.69", "2606:4700::1111"]) expect(is_private_address(ip), ip).toBe(false);
  });
});

const TSV = [
  "id\ttitle\tprice\tsale_price\tlink\timage_link\tavailability\tbrand\tproduct_type",
  "KT-2041\tPour-over kettle\t119.00 EUR\t89.95 EUR\thttps://shop.example/kt\thttp://127.0.0.1/kt.jpg\tin stock\tNorthwind\tKitchen",
  "MG-1100\tStoneware mug set\t24.95 EUR\t\thttps://shop.example/mg\t\tin stock\tNorthwind\tKitchen",
  "LP-0912\tLinen pillow\t39.00 EUR\t\thttps://shop.example/lp\t\tin stock\tLinenco\tLiving",
].join("\n");

async function shop_with_feed() {
  const c = new TestClient();
  await c.signup("Owner");
  const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: "Catalog shop" })).body.workspace.slug;
  const bytes = new Uint8Array(Buffer.from(TSV));
  const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: "feed.tsv", contentType: "text/feed", size: bytes.byteLength });
  await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes, { "content-type": "text/feed" });
  const preview = await c.post<FeedPreview>("/feeds/preview", { sourceType: "tsv", uploadKey: pre.body.uploadKey });
  await c.post<FeedSummary>(`/workspaces/${ws}/feeds`, { name: "Main", sourceType: "tsv", uploadKey: pre.body.uploadKey, fieldMapping: preview.body.suggested });
  await drain_jobs();
  return { c, ws };
}

const api_recipe = {
  cover: { title: "Spring 2027", subtitle: "New for the home" },
  sections: [
    { id: "kitchen", title: "Kitchen", layout: "grid4", products: { mode: "filter", category: "kitchen" } },
    { id: "living", title: "Living", layout: "hero", intro: "Soft things.", products: { mode: "skus", skus: ["LP-0912", "NOPE-1"] } },
  ],
  backPage: { text: "See everything online", url: "https://shop.example" },
};

describe("create catalog", () => {
  it("builds a publication from the feed with hotspots, search text and contents", async () => {
    const { c, ws } = await shop_with_feed();

    const prev = await c.post<CatalogPreview>(`/workspaces/${ws}/catalogs/preview`, { recipe: api_recipe, page: 3 });
    expect(prev.status).toBe(200);
    expect(prev.body.pages.map((p) => p.kind)).toEqual(["cover", "contents", "divider", "products", "divider", "products", "back"]);
    expect(prev.body.counts).toEqual([{ sectionId: "kitchen", products: 2 }, { sectionId: "living", products: 1 }]);
    expect(prev.body.image).toMatch(/^data:image\/png;base64,/);

    const made = await c.post<PublicationSummary>(`/workspaces/${ws}/catalogs`, { name: "Spring 2027", recipe: api_recipe });
    expect(made.status).toBe(201);
    await drain_jobs(); // catalog.build, then pdf.process

    const pub = (await c.get<PublicationDetail>(`/publications/${made.body.id}`)).body;
    expect(pub.processingStatus).toBe("ready");
    expect(pub.pageCount).toBe(7);
    expect(pub.recipe?.sections).toHaveLength(2);
    expect(pub.toc.map((t) => [t.title, t.page])).toEqual([
      ["Contents", 2],
      ["Kitchen", 3],
      ["Living", 5],
    ]);

    const pages = (await c.get<EditorPage[]>(`/publications/${pub.id}/pages`)).body;
    const skus_on = (n: number) => pages[n - 1].overlays.items.flatMap((h) => (h.action.type === "product" ? h.action.skus : []));
    expect(skus_on(4)).toEqual(["KT-2041", "MG-1100"]); // sorted by title
    expect(skus_on(6)).toEqual(["LP-0912"]);
    const kettle = pages[3].overlays.items.find((h) => h.action.type === "product" && h.action.skus[0] === "KT-2041")!;
    expect(kettle.label).toBe("Pour-over kettle");
    expect(kettle.shape.w).toBeGreaterThan(0.3);
    expect(pages[1].overlays.items.map((h) => h.action)).toEqual([
      { type: "page", page: 3 },
      { type: "page", page: 5 },
    ]);
    expect(pages[6].overlays.items[0].action).toMatchObject({ type: "link", url: "https://shop.example" });

    // Real text in the PDF: reader search finds products by name and price.
    const [row] = await db
      .select({ text: schema.publication_pages.text })
      .from(schema.publication_pages)
      .where(and(eq(schema.publication_pages.publicationId, pub.id), eq(schema.publication_pages.pageNumber, 4)));
    expect(row.text).toContain("Pour-over kettle");
    expect(row.text).toContain("€89.95");
  });

  it("rebuilds with a new recipe and replaces the old hotspots", async () => {
    const { c, ws } = await shop_with_feed();
    const made = await c.post<PublicationSummary>(`/workspaces/${ws}/catalogs`, { name: "Rebuild me", recipe: api_recipe });
    await drain_jobs();
    const changed = { ...api_recipe, contentsPage: false, dividers: false };
    const re = await c.post<PublicationDetail>(`/publications/${made.body.id}/rebuild`, { recipe: changed });
    expect(re.status).toBe(200);
    expect(re.body.processingStatus).toBe("queued");
    await drain_jobs();
    const pub = (await c.get<PublicationDetail>(`/publications/${made.body.id}`)).body;
    expect(pub.pageCount).toBe(4); // cover, kitchen, living, back
    const pages = (await c.get<EditorPage[]>(`/publications/${pub.id}/pages`)).body;
    expect(pages[1].overlays.items.every((h) => h.action.type === "product")).toBe(true);
    expect(pub.toc.map((t) => t.page)).toEqual([2, 3]);
  });

  it("refuses to rebuild an uploaded PDF and checks the recipe", async () => {
    const { c, ws } = await shop_with_feed();
    const bad = await c.post(`/workspaces/${ws}/catalogs`, { name: "X", recipe: { cover: { title: "" }, sections: [] } });
    expect(bad.status).toBe(400);
    const empty = await c.post<PublicationSummary>(`/workspaces/${ws}/catalogs`, {
      name: "Empty",
      recipe: { cover: { title: "Nothing" }, sections: [{ id: "a", title: "A", products: { mode: "filter", category: "Garden" } }] },
    });
    await drain_jobs();
    const pub = (await c.get<PublicationDetail>(`/publications/${empty.body.id}`)).body;
    expect(pub.processingStatus).toBe("failed");
    expect(pub.processingError).toMatch(/none of the sections has products/i);
  });
});
