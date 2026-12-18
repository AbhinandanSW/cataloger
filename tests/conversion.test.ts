import { describe, expect, it } from "vitest";
import type { EditorPage, PresignResponse, PublicationDetail, PublicationSummary, WorkspaceResponse } from "@/types/api";
import { pdf_worker_count } from "@/worker/jobs/pdf/pdf_run";
import { drain_jobs } from "@/worker/jobs";
import { TestClient } from "./apiClient";
import { make_test_pdf, type TestPage } from "./fixtures/pdf";

// 12 pages: a link on page 3, a printed web address on page 7, and a spread at page 10.
const PAGES: TestPage[] = Array.from({ length: 12 }, (_, i) =>
  i === 9
    ? { w: 1190, h: 842, text: `Spread ${i + 1}` }
    : {
        w: 595,
        h: 842,
        text: `Page ${i + 1}`,
        ...(i === 2 ? { link: "https://shop.example/three" } : {}),
        ...(i === 6 ? { lines: [{ x: 60, y: 200, text: "Visit www.shop.example/seven" }] } : {}),
      },
);

async function convert(workers: string) {
  process.env.PDF_WORKERS = workers;
  try {
    const c = new TestClient();
    await c.signup("Big");
    const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: `Big ${workers}` })).body.workspace.slug;
    const bytes = make_test_pdf(PAGES);
    const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: "big.pdf", contentType: "application/pdf", size: bytes.byteLength });
    await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes);
    const pub = (
      await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, {
        name: "Big",
        uploadKey: pre.body.uploadKey,
        autoHotspots: { links: true, urls: true, products: false },
      })
    ).body;
    await drain_jobs();
    const detail = (await c.get<PublicationDetail>(`/publications/${pub.id}`)).body;
    const pages = (await c.get<EditorPage[]>(`/publications/${pub.id}/pages`)).body;
    return { detail, pages };
  } finally {
    delete process.env.PDF_WORKERS;
  }
}

/** Comparable summary: size and hotspot targets per page (ids and image paths differ per run). */
const summary = (pages: EditorPage[]) =>
  pages.map((p) => [p.pageNumber, p.width, p.height, p.overlays.items.map((h) => (h.action.type === "link" ? h.action.url : h.action.type)).sort()]);

describe("parallel PDF conversion", () => {
  it("picks a worker count from the page count and PDF_WORKERS", () => {
    process.env.PDF_WORKERS = "3";
    expect(pdf_worker_count(4)).toBe(0); // small PDFs stay in the job's thread
    expect(pdf_worker_count(12)).toBe(3);
    process.env.PDF_WORKERS = "0";
    expect(pdf_worker_count(500)).toBe(0);
    delete process.env.PDF_WORKERS;
    expect(pdf_worker_count(500)).toBeGreaterThanOrEqual(1);
  });

  it("gives the same pages and hotspots with worker threads as without", async () => {
    const parallel = await convert("2");
    const single = await convert("0");

    expect(parallel.detail).toMatchObject({ processingStatus: "ready", pageCount: 13, processingProgress: 13 });
    expect(parallel.pages.map((p) => p.pageNumber)).toEqual(Array.from({ length: 13 }, (_, i) => i + 1));
    expect(summary(parallel.pages)).toEqual(summary(single.pages));
    expect(parallel.pages[2].overlays.items.map((h) => h.action)).toEqual([{ type: "link", url: "https://shop.example/three", newTab: true }]);
    expect(parallel.pages[6].overlays.items[0].action).toMatchObject({ type: "link", url: "https://www.shop.example/seven" });
    // The spread became two pages (10 and 11).
    expect([parallel.pages[9].width, parallel.pages[10].width]).toEqual([595, 595]);
    expect(parallel.pages.every((p) => p.images?.thumb)).toBe(true);
  }, 120_000); // converts two 12-page PDFs
});
