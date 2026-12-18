import sharp from "sharp";
import { describe, expect, it } from "vitest";
import type { EditorPage, PresignResponse, PublicationSummary, WorkspaceResponse } from "@/types/api";
import { get_file } from "@/server/services/storage";
import { drain_jobs } from "@/worker/jobs";
import { parse_hotspot_annotation } from "@/worker/jobs/hotspots/detect";
import { TestClient } from "./apiClient";
import { make_test_pdf } from "./fixtures/pdf";

describe("hotspot annotation JSON (Publitas format)", () => {
  it("reads product, video, external content, link and page annotations", () => {
    expect(parse_hotspot_annotation('{"type":"product","icon":true,"sku":"1234","dynamic":false}')).toMatchObject({
      action: { type: "product", skus: ["1234"], open: "overlay" },
    });
    expect(parse_hotspot_annotation('{"type":"product","sku":["A-1","B-2"],"icon":false}')).toMatchObject({
      style: { icon: "hidden" },
      action: { type: "product", skus: ["A-1", "B-2"] },
    });
    expect(parse_hotspot_annotation('{"type":"video","source":"https://vimeo.com/123456","appearance":"embed","autoplay":true}')).toMatchObject({
      action: { type: "video", source: "vimeo", url: "https://vimeo.com/123456", display: "inline", autoplay: true },
    });
    expect(parse_hotspot_annotation('{"type":"externalContent","source":"https://example.com","maxWidth":800,"maxHeight":600}')).toMatchObject({
      action: { type: "external", url: "https://example.com", maxWidth: 800, maxHeight: 600 },
    });
    expect(parse_hotspot_annotation('{"type":"link","url":"https://shop.example/sale"}')).toMatchObject({ action: { type: "link" } });
    expect(parse_hotspot_annotation('{"type":"page","page":7}')).toMatchObject({ action: { type: "page", page: 7 } });
  });

  it("copes with curly quotes and text around the JSON, and ignores ordinary comments", () => {
    expect(parse_hotspot_annotation("Hotspot: {\u201ctype\u201d:\u201cproduct\u201d,\u201csku\u201d:\u201cKT-2041\u201d} thanks")).toMatchObject({
      action: { type: "product", skus: ["KT-2041"] },
    });
    expect(parse_hotspot_annotation("Please make this photo bigger")).toBeNull();
    expect(parse_hotspot_annotation('{"type":"product"}')).toBeNull(); // no SKU
    expect(parse_hotspot_annotation('{"type":"image","source":"https://img.example/a.jpg"}')).toBeNull(); // needs a media library image
    expect(parse_hotspot_annotation('{"type":"link","url":"javascript:alert(1)"}')).toBeNull();
  });
});

/** The test PDF with comments drawn on page 1 (positions in PDF points, top-left origin). */
async function annotated_pdf() {
  const mupdf = await import("mupdf");
  const doc = mupdf.Document.openDocument(make_test_pdf(), "application/pdf") as InstanceType<typeof mupdf.PDFDocument>;
  const page = doc.loadPage(0) as InstanceType<typeof mupdf.PDFPage>;
  const add = (type: "Square" | "FreeText", rect: [number, number, number, number], contents: string, color: [number, number, number]) => {
    const a = page.createAnnotation(type);
    a.setRect(rect);
    a.setContents(contents);
    a.setColor(color);
    if (type === "Square") a.setBorderWidth(6);
    a.update();
  };
  add("Square", [100, 100, 300, 300], '{"type":"product","sku":"KT-2041","icon":false}', [1, 0, 0]); // red box: a hotspot
  add("Square", [320, 100, 520, 200], "{\u201ctype\u201d:\u201cvideo\u201d,\u201csource\u201d:\u201chttps://youtu.be/abcdef12345\u201d}", [1, 0, 0]);
  add("Square", [100, 500, 300, 700], "Make the logo bigger", [0, 0, 1]); // blue box: an ordinary comment
  const bytes = new Uint8Array(doc.saveToBuffer("").asUint8Array());
  doc.destroy();
  return bytes;
}

/** Counts pixels in a region of a page image that are mostly red or mostly blue. */
async function colours(key: string, region: { left: number; top: number; width: number; height: number }) {
  const { data, info } = await sharp(await get_file(key)).extract(region).raw().toBuffer({ resolveWithObject: true });
  let red = 0;
  let blue = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    if (r > 180 && g < 90 && b < 90) red++;
    if (b > 180 && r < 90 && g < 90) blue++;
  }
  return { red, blue };
}

describe("hotspot annotations in an uploaded PDF", () => {
  it("turns comment boxes with hotspot JSON into hotspots and hides them from the page image", async () => {
    const c = new TestClient();
    await c.signup("Designer");
    const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: "Annotated" })).body.workspace.slug;
    const bytes = await annotated_pdf();
    const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: "annotated.pdf", contentType: "application/pdf", size: bytes.byteLength });
    await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes, { "content-type": "application/pdf" });
    const pub = (
      await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, {
        name: "Annotated",
        uploadKey: pre.body.uploadKey,
        autoHotspots: { annotations: true, links: true, urls: false, products: false },
      })
    ).body;
    await drain_jobs();

    const [first] = (await c.get<EditorPage[]>(`/publications/${pub.id}/pages`)).body;
    const from_notes = first.overlays.items.filter((h) => h.id.startsWith("auto_annot"));
    expect(from_notes).toHaveLength(2);

    const product = from_notes.find((h) => h.action.type === "product")!;
    expect(product.action).toMatchObject({ skus: ["KT-2041"] });
    expect(product.style).toMatchObject({ icon: "hidden" });
    // Placed where the box was drawn (page is 595 × 842 points).
    expect(product.shape.x).toBeCloseTo(100 / 595, 1);
    expect(product.shape.y).toBeCloseTo(100 / 842, 1);
    expect(product.shape.w).toBeCloseTo(200 / 595, 1);
    expect(from_notes.find((h) => h.action.type === "video")!.action).toMatchObject({ url: "https://youtu.be/abcdef12345" });

    // The red hotspot boxes are gone from the page image; the ordinary blue comment still shows.
    const meta = await sharp(await get_file(first.images ? key_of(first.images.md) : "")).metadata();
    const sx = meta.width! / 595;
    const sy = meta.height! / 842;
    const box = (x0: number, y0: number, x1: number, y1: number) => ({
      left: Math.round(x0 * sx) - 4,
      top: Math.round(y0 * sy) - 4,
      width: Math.round((x1 - x0) * sx) + 8,
      height: Math.round((y1 - y0) * sy) + 8,
    });
    expect((await colours(key_of(first.images!.md), box(100, 100, 300, 300))).red).toBe(0);
    expect((await colours(key_of(first.images!.md), box(100, 500, 300, 700))).blue).toBeGreaterThan(20);
  });
});

/** Storage key from a page image URL (/api/internal/files/<key>). */
function key_of(url: string) {
  return url.replace(/^.*\/api\/internal\/files\//, "");
}
