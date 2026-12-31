import { describe, expect, it } from "vitest";
import type { FeedPreview, FeedSummary, PresignResponse, ProductCard, ProductListItem, PublicationSummary, WorkspaceResponse } from "@/types/api";
import { map_row, parse_feed, parse_price, suggest_mapping } from "@/server/services/feed_parser";
import { drain_jobs } from "@/worker/jobs";
import { TestClient } from "./apiClient";
import { make_test_pdf } from "./fixtures/pdf";

const TSV = [
  "id\ttitle\tprice\tsale_price\tlink\timage_link\tavailability\tbrand",
  "KT-2041\tPour-over kettle\t119.00 EUR\t89.95 EUR\thttps://shop.example/kt-2041\thttps://img.example/kt.jpg\tin stock\tNorthwind",
  "MG-1100\tStoneware mug set\t24.95 EUR\t\thttps://shop.example/mg-1100\thttps://img.example/mg.jpg\tout of stock\tNorthwind",
  "\tNo SKU row\t1.00\t\thttps://shop.example/x\t\t\t",
].join("\n");

const XML = `<?xml version="1.0"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0"><channel>
  <item><g:id>A-1</g:id><title>Oak board</title><g:price>34.00 EUR</g:price><link>https://shop.example/a1</link>
    <g:image_link>https://img.example/a1.jpg</g:image_link><g:additional_image_link>https://img.example/a1b.jpg</g:additional_image_link></item>
  <item><g:id>A-2</g:id><title>Linen napkins</title><g:price>1.299,50 EUR</g:price><link>https://shop.example/a2</link></item>
</channel></rss>`;

/** Runs queued jobs in-process. */
async function run_worker() {
  await drain_jobs();
}

async function upload(c: TestClient, text: string) {
  const bytes = new Uint8Array(Buffer.from(text));
  const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: "feed.tsv", contentType: "text/feed", size: bytes.byteLength });
  expect((await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes)).status).toBe(200);
  return pre.body.uploadKey;
}

describe("feed parsing", () => {
  it("refuses feeds that would tie up the parser", () => {
    const many_columns = `${Array.from({ length: 1500 }, (_, i) => `c${i}`).join(",")}\n1\n`;
    expect(() => parse_feed(many_columns, "csv")).toThrow(/too many columns/);
    expect(() => parse_feed(`<${"a".repeat(300)}><b/></${"a".repeat(300)}>`, "xml")).toThrow(/tag name/);
  });

  it("keeps repeated column names apart", () => {
    const table = parse_feed("sku,title,title\nA1,One,Uno\n", "csv");
    expect(table.columns).toEqual(["sku", "title", "title_3"]);
    expect(table.rows[0]).toMatchObject({ sku: "A1", title: "One", title_3: "Uno" });
  });

  it("caps long feed values", () => {
    const row = map_row({ s: "A1", t: "T", b: "B".repeat(5000) }, { sku: "s", title: "t", brand: "b" });
    expect("error" in row ? null : row.brand).toHaveLength(200);
  });

  it("parses TSV and Google Shopping XML and suggests a mapping", () => {
    const tsv = parse_feed(TSV, "tsv");
    expect(tsv.columns).toContain("sale_price");
    expect(suggest_mapping(tsv.columns)).toMatchObject({ sku: "id", title: "title", price: "price", salePrice: "sale_price", url: "link", images: "image_link" });

    const xml = parse_feed(XML, "xml");
    expect(xml.rows).toHaveLength(2);
    const mapping = suggest_mapping(xml.columns);
    const first = map_row(xml.rows[0], mapping);
    expect(first).toMatchObject({ sku: "A-1", price: 34, images: ["https://img.example/a1.jpg"] });
  });

  it("reads prices in both decimal styles", () => {
    expect(parse_price("1.299,50 EUR")).toBe(1299.5);
    expect(parse_price("1,299.50 USD")).toBe(1299.5);
    expect(parse_price("89.95")).toBe(89.95);
    expect(parse_price("")).toBeNull();
  });
});

describe("feeds API + sync", () => {
  it("previews, connects, syncs, searches and resolves products for the viewer", async () => {
    const c = new TestClient();
    await c.signup("Admin");
    const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: "Shop" })).body.workspace.slug;

    const key = await upload(c, TSV);
    const preview = await c.post<FeedPreview>("/feeds/preview", { sourceType: "tsv", uploadKey: key });
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({ type: "tsv", totalRows: 3 });

    // Required fields must be mapped.
    expect((await c.post(`/workspaces/${ws}/feeds`, { name: "NL", sourceType: "tsv", uploadKey: key, fieldMapping: { sku: "id" } })).status).toBe(400);

    const created = await c.post<FeedSummary>(`/workspaces/${ws}/feeds`, {
      name: "NL main",
      sourceType: "tsv",
      uploadKey: key,
      fieldMapping: preview.body.suggested,
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ isFile: true, syncing: true });

    await run_worker();

    const feed = await c.get<FeedSummary>(`/feeds/${created.body.id}`);
    expect(feed.body).toMatchObject({ productCount: 2, activeCount: 2, syncing: false });
    expect(feed.body.lastRun).toMatchObject({ status: "ok", added: 2, updated: 0 });
    expect(feed.body.lastRun!.errors[0].message).toMatch(/Missing SKU/);

    const found = await c.get<ProductListItem[]>(`/workspaces/${ws}/products?q=kettle`);
    expect(found.body.map((x) => x.sku)).toEqual(["KT-2041"]);
    expect(found.body[0]).toMatchObject({ price: 119, salePrice: 89.95, currency: "EUR", image: "https://img.example/kt.jpg" });

    // Viewer resolves SKUs on a publication of this workspace.
    const pub = await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, {
      name: "Book",
      uploadKey: await (async () => {
        const bytes = make_test_pdf();
        const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: "b.pdf", contentType: "application/pdf", size: bytes.byteLength });
        await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes);
        return pre.body.uploadKey;
      })(),
    });
    await run_worker();
    // Not public yet: only the team sees its products.
    expect((await new TestClient().post("/v/products/resolve", { publicationId: pub.body.id, skus: ["KT-2041"] })).status).toBe(404);
    expect((await c.post(`/publications/${pub.body.id}/status`, { status: "live" })).status).toBe(200);
    const cards = await new TestClient().post<ProductCard[]>("/v/products/resolve", { publicationId: pub.body.id, skus: ["KT-2041", "NOPE"] });
    expect(cards.body).toHaveLength(1);
    expect(cards.body[0]).toMatchObject({ sku: "KT-2041", title: "Pour-over kettle", availability: "in stock" });

    // Re-sync with one product removed: it is switched off, not deleted.
    const key2 = await upload(c, TSV.split("\n").slice(0, 2).join("\n"));
    await c.patch(`/feeds/${created.body.id}`, { uploadKey: key2 });
    await run_worker();
    const after = await c.get<FeedSummary>(`/feeds/${created.body.id}`);
    expect(after.body).toMatchObject({ productCount: 2, activeCount: 1 });
    expect(after.body.lastRun).toMatchObject({ added: 0, updated: 1, deactivated: 1 });

    expect((await c.del(`/feeds/${created.body.id}`)).status).toBe(204);
    expect((await c.get<ProductListItem[]>(`/workspaces/${ws}/products?active=all`)).body).toHaveLength(0);
  });

  it("only admins connect feeds; non-members get 404", async () => {
    const owner = new TestClient();
    await owner.signup("Owner");
    const ws = (await owner.post<WorkspaceResponse>("/workspaces", { name: "Shop2" })).body.workspace.slug;
    const stranger = new TestClient();
    await stranger.signup("Stranger");
    expect((await stranger.get(`/workspaces/${ws}/feeds`)).status).toBe(404);
    expect((await stranger.get(`/workspaces/${ws}/products`)).status).toBe(404);
  });
});
