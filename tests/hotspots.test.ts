import { describe, expect, it } from "vitest";
import type { DetectHotspotsResult, EditorPage, FeedPreview, FeedSummary, JobResponse, PresignResponse, PublicationSummary, WorkspaceResponse } from "@/types/api";
import type { Hotspot } from "@/types/overlay";
import { build_product_index, find_product_mentions, merge_detected } from "@/worker/jobs/hotspots/detect";
import { drain_jobs } from "@/worker/jobs";
import { TestClient } from "./apiClient";
import { make_test_pdf, type TestPage } from "./fixtures/pdf";

const TSV = [
  "id\ttitle\tprice\tlink\tgtin",
  "KT-2041\tPour-over kettle\t89.95\thttps://shop.example/kt-2041\t",
  "MG-1100\tStoneware mug set of four\t24.95\thttps://shop.example/mugs\t",
  "OB-77\tOak serving board large\t34.00\thttps://shop.example/oak\t8712345678906",
  "AB\tToo short sku\t1.00\thttps://shop.example/ab\t",
].join("\n");

// Page 1: kettle photo + SKU caption, a printed web address and an email.
// Page 2: the mug set by title, the board by GTIN, and its product URL printed.
const PAGES: TestPage[] = [
  {
    w: 595,
    h: 842,
    text: "Coffee corner",
    images: [[60, 500, 200, 200]],
    lines: [
      { x: 60, y: 480, text: "Pour-over kettle  KT-2041" },
      { x: 60, y: 200, text: "More at www.northwind.example/coffee" },
      { x: 60, y: 170, text: "Questions? hello@northwind.example" },
      { x: 330, y: 480, text: "AB is not a product here" },
    ],
  },
  {
    w: 595,
    h: 842,
    text: "Table",
    images: [[60, 500, 200, 200], [330, 500, 200, 200]],
    lines: [
      { x: 60, y: 480, text: "Stoneware mug set of four" },
      { x: 330, y: 480, text: "EAN 8712345678906" },
      { x: 330, y: 460, text: "shop.example/oak" },
    ],
  },
];

describe("hotspot detection (pure)", () => {
  const index = build_product_index([
    { sku: "KT-2041", title: "Pour-over kettle", gtin: null, url: "https://shop.example/kt-2041" },
    { sku: "AB", title: "Too short sku", gtin: null, url: null },
    { sku: "MG-1100", title: "Stoneware mug set of four", gtin: null, url: null },
  ]);

  it("matches SKUs case-insensitively, ignores short SKUs and short titles", () => {
    const hits = find_product_mentions("Kettle (kt-2041), AB, Stoneware Mug Set Of Four", index);
    expect(hits.map((h) => [h.sku, h.why])).toEqual([
      ["KT-2041", "sku"],
      ["MG-1100", "title"],
    ]);
  });

  it("matches product URLs with or without scheme and www", () => {
    const hits = find_product_mentions("Order at https://www.shop.example/kt-2041/", index);
    expect(hits).toEqual([expect.objectContaining({ sku: "KT-2041", why: "url" })]);
  });

  it("never touches hand-made hotspots and skips duplicates", () => {
    const mine: Hotspot = {
      id: "mine",
      zIndex: 0,
      shape: { kind: "rect", x: 0.1, y: 0.1, w: 0.3, h: 0.3 },
      action: { type: "product", skus: ["KT-2041"], open: "overlay" },
    };
    const detected: Hotspot[] = [
      { ...mine, id: "auto_product_1_0", shape: { kind: "rect", x: 0.6, y: 0.6, w: 0.1, h: 0.1 } }, // same product elsewhere
      { id: "auto_url_1_1", zIndex: 0, shape: { kind: "rect", x: 0.15, y: 0.15, w: 0.1, h: 0.05 }, action: { type: "link", url: "https://a.example", newTab: true } }, // inside mine
      { id: "auto_url_1_2", zIndex: 0, shape: { kind: "rect", x: 0.5, y: 0.9, w: 0.3, h: 0.05 }, action: { type: "link", url: "https://b.example", newTab: true } },
    ];
    const { overlays, added } = merge_detected({ schemaVersion: 1, items: [mine] }, detected);
    expect(added).toBe(1);
    expect(overlays.items.map((h) => h.id)).toEqual(["mine", "auto_url_1_2"]);
    expect(merge_detected(overlays, detected).added).toBe(0); // running again adds nothing
  });
});

async function setup() {
  const c = new TestClient();
  await c.signup("Editor");
  const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: "Auto" })).body.workspace.slug;

  const feed_bytes = new Uint8Array(Buffer.from(TSV));
  const fpre = await c.post<PresignResponse>("/uploads/presign", { fileName: "feed.tsv", contentType: "text/feed", size: feed_bytes.byteLength });
  await c.request("PUT", `/uploads/${fpre.body.uploadKey}`, feed_bytes);
  const preview = await c.post<FeedPreview>("/feeds/preview", { sourceType: "tsv", uploadKey: fpre.body.uploadKey });
  const feed = await c.post<FeedSummary>(`/workspaces/${ws}/feeds`, {
    name: "Main",
    sourceType: "tsv",
    uploadKey: fpre.body.uploadKey,
    fieldMapping: { ...preview.body.suggested, gtin: "gtin" },
  });
  expect(feed.status).toBe(201);

  const bytes = make_test_pdf(PAGES);
  const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: "c.pdf", contentType: "application/pdf", size: bytes.byteLength });
  await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes);
  return { c, ws, uploadKey: pre.body.uploadKey };
}

const kinds = (page: EditorPage) =>
  page.overlays.items.map((h) => (h.action.type === "product" ? `product:${h.action.skus.join("+")}` : h.action.type === "link" ? `link:${h.action.url}` : h.action.type));

describe("auto-hotspotting", () => {
  it("adds URL, email and product hotspots on upload", async () => {
    const { c, ws, uploadKey } = await setup();
    await drain_jobs(); // feed sync
    const pub = await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, {
      name: "Auto on upload",
      uploadKey,
      autoHotspots: { links: true, urls: true, products: true },
    });
    await drain_jobs();

    const pages = (await c.get<EditorPage[]>(`/publications/${pub.body.id}/pages`)).body;
    expect(kinds(pages[0]).sort()).toEqual(["link:https://www.northwind.example/coffee", "link:mailto:hello@northwind.example", "product:KT-2041"]);
    expect(kinds(pages[1]).sort()).toEqual(["product:MG-1100", "product:OB-77"]);

    // The product hotspot covers the photo above the caption, not just the SKU text.
    const kettle = pages[0].overlays.items.find((h) => h.action.type === "product")!;
    expect(kettle.shape.h).toBeGreaterThan(0.2);
    expect(kettle.shape.y).toBeLessThan((842 - 700) / 842 + 0.01);
  });

  it("runs on demand, keeps existing hotspots and reports what it added", async () => {
    const { c, ws, uploadKey } = await setup();
    const pub = await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, { name: "Later", uploadKey });
    await drain_jobs(); // feed sync + conversion without auto-detect

    const id = pub.body.id;
    let pages = (await c.get<EditorPage[]>(`/publications/${id}/pages`)).body;
    expect(pages[0].overlays.items).toHaveLength(0);

    // A hand-made hotspot on page 2 over the mug photo.
    const mine: Hotspot = { id: "mine", zIndex: 0, label: "Mugs", shape: { kind: "rect", x: 0.08, y: 0.15, w: 0.4, h: 0.3 }, action: { type: "product", skus: ["MG-1100"], open: "overlay" } };
    expect((await c.put(`/publications/${id}/pages/2/overlays`, { overlays: { schemaVersion: 1, items: [mine] }, version: pages[1].overlaysVersion })).status).toBe(200);

    expect((await c.post(`/publications/${id}/hotspots/detect`, { links: false, urls: false, products: false })).status).toBe(400);
    const started = await c.post<JobResponse>(`/publications/${id}/hotspots/detect`, { urls: true, products: true });
    expect(started.status).toBe(202);
    expect(started.body.status).toBe("queued");
    await drain_jobs();

    const done = await c.get<JobResponse<DetectHotspotsResult>>(`/publications/${id}/jobs/${started.body.id}`);
    expect(done.body.status).toBe("done");
    expect(done.body.result).toMatchObject({ pagesScanned: 2, pagesChanged: 2, added: { links: 0, urls: 2, products: 2 }, catalogSize: 4 });

    pages = (await c.get<EditorPage[]>(`/publications/${id}/pages`)).body;
    expect(pages[1].overlays.items[0]).toEqual(mine);
    expect(kinds(pages[1]).sort()).toEqual(["product:MG-1100", "product:OB-77"]);

    // Running it again finds nothing new.
    const again = await c.post<JobResponse>(`/publications/${id}/hotspots/detect`, {});
    await drain_jobs();
    expect((await c.get<JobResponse<DetectHotspotsResult>>(`/publications/${id}/jobs/${again.body.id}`)).body.result).toMatchObject({ pagesChanged: 0 });

    // Jobs are only visible to members of the workspace.
    const stranger = new TestClient();
    await stranger.signup("Stranger");
    expect((await stranger.get(`/publications/${id}/jobs/${again.body.id}`)).status).toBe(404);
  });
});
