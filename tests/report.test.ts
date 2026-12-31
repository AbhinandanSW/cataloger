import { inflateRawSync } from "node:zlib";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/server/db/client";
import { dispatch_internal } from "@/server/api";
import { toc_sections, section_of } from "@/server/services/publication_report";
import { build_xlsx, col_name } from "@/server/services/xlsx";
import type { EditorPage, FeedPreview, FeedSummary, PresignResponse, PublicationDetail, WorkspaceResponse } from "@/types/api";
import type { Hotspot } from "@/types/overlay";
import { INTERNAL_API_BASE } from "@/common/api_client";
import { drain_jobs } from "@/worker/jobs";
import { TestClient } from "./apiClient";
import { make_test_pdf } from "./fixtures/pdf";

const TSV = [
  "id\ttitle\tprice\tsale_price\tlink\timage_link\tavailability\tbrand",
  "KT-2041\tPour-over kettle\t119.00 EUR\t89.95 EUR\thttps://shop.example/kt\thttps://img.example/kt.jpg\tin stock\tNorthwind",
  "MG-1100\tStoneware mug set\t24.95 EUR\t\thttps://shop.example/mg\thttps://img.example/mg.jpg\tin stock\tNorthwind",
].join("\n");

/** Files of a zip archive (the ones buildXlsx writes: deflate, sizes in the local headers). */
function unzip(buf: Buffer): Map<string, string> {
  const out = new Map<string, string>();
  let at = 0;
  while (buf.readUInt32LE(at) === 0x04034b50) {
    const size = buf.readUInt32LE(at + 18);
    const name_len = buf.readUInt16LE(at + 26);
    const extra = buf.readUInt16LE(at + 28);
    const name = buf.subarray(at + 30, at + 30 + name_len).toString("utf8");
    const start = at + 30 + name_len + extra;
    out.set(name, inflateRawSync(buf.subarray(start, start + size)).toString("utf8"));
    at = start + size;
  }
  return out;
}

/** Text of every cell in a sheet's XML, row by row, placed by column (empty cells are ""). */
function cells(xml: string): string[][] {
  const col = (ref: string) => [...ref.replace(/\d+/, "")].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  return [...xml.matchAll(/<row [^>]*>(.*?)<\/row>/g)].map((row) => {
    const out: string[] = [];
    for (const c of row[1].matchAll(/<c r="([A-Z]+\d+)"[^>]*?(?:\/>|>(.*?)<\/c>)/g)) {
      const inner = c[2] ?? "";
      out[col(c[1])] = inner.match(/<t[^>]*>(.*?)<\/t>/)?.[1] ?? inner.match(/<v>(.*?)<\/v>/)?.[1] ?? "";
    }
    return Array.from(out, (v) => v ?? "");
  });
}

async function upload(c: TestClient, bytes: Uint8Array, file_name: string, contentType: string) {
  const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: file_name, contentType, size: bytes.byteLength });
  await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes, { "content-type": contentType });
  return pre.body.uploadKey;
}

describe("xlsx writer", () => {
  it("names columns like Excel", () => {
    expect([0, 25, 26, 27, 701, 702].map(col_name)).toEqual(["A", "Z", "AA", "AB", "ZZ", "AAA"]);
  });

  it("writes a valid zip with escaped text, numbers, links and unique sheet names", () => {
    const file = build_xlsx([
      { name: "Data", columns: [{ header: "Name" }, { header: "Price", format: "money" }], rows: [["A & <B>", 9.5], [{ v: "Shop", link: "https://x.example/?a=1&b=2" }, null]] },
      { name: "Data", rows: [["second"]] },
    ]);
    const files = unzip(file);
    expect(files.get("xl/workbook.xml")).toContain('name="Data 2"');
    const sheet = files.get("xl/worksheets/sheet1.xml")!;
    expect(cells(sheet)).toEqual([["Name", "Price"], ["A &amp; &lt;B&gt;", "9.5"], ["Shop"]]);
    expect(sheet).toContain('<pane ySplit="1"');
    expect(files.get("xl/worksheets/_rels/sheet1.xml.rels")).toContain('Target="https://x.example/?a=1&amp;b=2"');
  });
});

describe("table of contents sections", () => {
  it("ends each section before the next one at its level or above", () => {
    const s = toc_sections(
      [
        { id: "a", title: "Kitchen", page: 2, level: 0 },
        { id: "b", title: "Coffee", page: 3, level: 1 },
        { id: "c", title: "Tea", page: 5, level: 1 },
        { id: "d", title: "Living", page: 7, level: 0 },
      ],
      10,
    );
    expect(s.map((x) => [x.title, x.page, x.lastPage, x.path])).toEqual([
      ["Kitchen", 2, 6, "Kitchen"],
      ["Coffee", 3, 4, "Kitchen › Coffee"],
      ["Tea", 5, 6, "Kitchen › Tea"],
      ["Living", 7, 10, "Living"],
    ]);
    expect(section_of(s, 1)).toBe("");
    expect(section_of(s, 2)).toBe("Kitchen");
    expect(section_of(s, 4)).toBe("Kitchen › Coffee");
    expect(section_of(s, 9)).toBe("Living");
  });
});

describe("publication report", () => {
  it("lists pages, products and analytics per page and section as an Excel file", async () => {
    const team = new TestClient();
    await team.signup("Owner");
    const ws = (await team.post<WorkspaceResponse>("/workspaces", { name: "Report shop" })).body.workspace.slug;
    const feed_key = await upload(team, new Uint8Array(Buffer.from(TSV)), "feed.tsv", "text/feed");
    const preview = await team.post<FeedPreview>("/feeds/preview", { sourceType: "tsv", uploadKey: feed_key });
    await team.post<FeedSummary>(`/workspaces/${ws}/feeds`, { name: "Main", sourceType: "tsv", uploadKey: feed_key, fieldMapping: preview.body.suggested });
    const pdf_key = await upload(team, make_test_pdf(), "book.pdf", "application/pdf");
    const pub = (await team.post<PublicationDetail>(`/workspaces/${ws}/publications`, { name: "Spring book", uploadKey: pdf_key })).body;
    await drain_jobs();

    // Contents: a cover, then a Kitchen chapter from page 2.
    expect((await team.patch(`/publications/${pub.id}`, { toc: [{ id: "k", title: "Kitchen", page: 2, level: 0 }] })).status).toBe(200);

    // Page 2: one hotspot with two products (one not in the feed), and one link.
    const pages = (await team.get<EditorPage[]>(`/publications/${pub.id}/pages`)).body;
    const items: Hotspot[] = [
      { id: "hs-kettle", zIndex: 0, label: "Kettle", shape: { kind: "rect", x: 0.1, y: 0.1, w: 0.3, h: 0.3 }, action: { type: "product", skus: ["KT-2041", "ZZ-404"], open: "overlay" } },
      { id: "hs-link", zIndex: 0, shape: { kind: "rect", x: 0.5, y: 0.5, w: 0.2, h: 0.1 }, action: { type: "link", url: "https://shop.example", newTab: true } },
    ];
    expect((await team.put(`/publications/${pub.id}/pages/2/overlays`, { overlays: { schemaVersion: 1, items }, version: pages[1].overlaysVersion })).status).toBe(200);

    expect((await team.post(`/publications/${pub.id}/status`, { status: "live" })).status).toBe(200);
    const reader = new TestClient();
    const send = (session_id: string, events: unknown[]) => reader.post("/v/events", { publicationId: pub.id, sessionId: session_id, events });
    await send("session-aaaa", [{ type: "view" }, { type: "page", page: 1 }, { type: "page", page: 2 }, { type: "hotspot", page: 2, hotspotId: "hs-kettle" }, { type: "product", page: 2, sku: "KT-2041" }]);
    await send("session-bbbb", [{ type: "view" }, { type: "page", page: 2 }, { type: "hotspot", page: 2, hotspotId: "hs-kettle" }, { type: "cta", page: 2, sku: "KT-2041" }]);

    const [ws_row] = await db.select({ id: schema.workspaces.id }).from(schema.workspaces).where(eq(schema.workspaces.slug, ws));
    await db.insert(schema.orders).values({
      number: `CT-${crypto.randomUUID().slice(0, 6)}`,
      workspaceId: ws_row.id,
      publicationId: pub.id,
      publicationName: pub.name,
      email: "buyer@example.com",
      items: [{ sku: "KT-2041", title: "Pour-over kettle", qty: 2, price: 89.95, image: null, url: null }],
      currency: "EUR",
      total: 179.9,
    });

    const res = await dispatch_internal(
      new Request(`http://localhost${INTERNAL_API_BASE}/publications/${pub.id}/report`, { headers: { host: "localhost", cookie: team.cookie } }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("spreadsheetml");
    expect(res.headers.get("content-disposition")).toMatch(/attachment; filename=".+-report-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.xlsx"/);

    const files = unzip(Buffer.from(await res.arrayBuffer()));
    const names = [...files.get("xl/workbook.xml")!.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]);
    expect(names).toEqual(["Summary", "Contents", "Pages", "Products", "Hotspots", "Daily"]);
    const sheet = (n: number) => cells(files.get(`xl/worksheets/sheet${n}.xml`)!);

    // Contents: Kitchen covers page 2 to the end, with both readers and the kettle order.
    const contents = sheet(2);
    expect(contents[1].slice(0, 3)).toEqual(["Kitchen", "1", "2"]);
    expect(contents[1][6]).toBe("2"); // readers
    expect(contents[1][11]).toBe("2"); // units ordered

    // Pages: page 2 is in Kitchen with 2 views, 2 hotspots, 2 products.
    const page2 = sheet(3).find((r) => r[0] === "2")!;
    expect(page2.slice(0, 4)).toEqual(["2", "Kitchen", "2", "2"]);
    expect(page2).toContain("KT-2041, ZZ-404");
    expect(page2.join("|")).toContain("Pour-over kettle, ZZ-404 (not in feed)");

    // Products: the kettle with feed data and its numbers, and the unknown SKU marked.
    const products = sheet(4);
    const kettle = products.find((r) => r[2] === "KT-2041")!;
    expect(kettle.slice(0, 5)).toEqual(["2", "Kitchen", "KT-2041", "Pour-over kettle", "Northwind"]);
    expect(kettle).toContain("Yes");
    expect(products.find((r) => r[2] === "ZZ-404")).toContain("No");
    const header = products[0];
    expect(kettle[header.indexOf("Hotspot clicks")]).toBe("2");
    expect(kettle[header.indexOf("Opens on this page")]).toBe("1");
    expect(kettle[header.indexOf("Shop clicks on this page")]).toBe("1");
    expect(kettle[header.indexOf("Units ordered")]).toBe("2");
    expect(kettle[header.indexOf("Product page")]).toBe("https://shop.example/kt");

    // Hotspots: both, with their clicks.
    const hs = sheet(5);
    expect(hs.find((r) => r[3] === "Kettle")?.[5]).toBe("2");
    expect(hs.some((r) => r[4] === "https://shop.example")).toBe(true);

    // Summary totals.
    const summary = sheet(1).map((r) => r.join("="));
    expect(summary).toContain("Readers (unique visits)=2");
    expect(summary).toContain("Orders=1");
  });

  it("is only for members of the workspace", async () => {
    const team = new TestClient();
    await team.signup("Owner");
    const ws = (await team.post<WorkspaceResponse>("/workspaces", { name: "Private" })).body.workspace.slug;
    const pdf_key = await upload(team, make_test_pdf(), "book.pdf", "application/pdf");
    const pub = (await team.post<PublicationDetail>(`/workspaces/${ws}/publications`, { name: "Secret", uploadKey: pdf_key })).body;
    const stranger = new TestClient();
    await stranger.signup("Stranger");
    expect((await stranger.get(`/publications/${pub.id}/report`)).status).toBe(404);
  });
});
