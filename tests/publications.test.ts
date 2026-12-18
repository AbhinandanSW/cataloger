import { describe, expect, it } from "vitest";
import type {
  EditorPage,
  Paged,
  PresignResponse,
  PublicationDetail,
  PublicationSummary,
  ViewerManifest,
  ViewerPagesChunk,
  WorkspaceResponse,
} from "@/types/api";
import { drain_jobs } from "@/worker/jobs";
import { to_page_shape } from "@/worker/jobs/hotspots/detect";
import { plan_output_pages } from "@/worker/jobs/pdf/process_pdf";
import { TestClient } from "./apiClient";
import { make_test_pdf } from "./fixtures/pdf";

/** Runs queued worker jobs in-process (what `npm run worker` does in the background). */
async function run_worker() {
  await drain_jobs();
}

async function setup() {
  const c = new TestClient();
  await c.signup("Editor");
  const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: "Pubs" })).body.workspace.slug;
  return { c, ws };
}

async function upload_pdf(c: TestClient, bytes = make_test_pdf()) {
  const presign = await c.post<PresignResponse>("/uploads/presign", {
    fileName: "catalog.pdf",
    contentType: "application/pdf",
    size: bytes.byteLength,
  });
  expect(presign.status).toBe(201);
  const put = await c.request("PUT", `/uploads/${presign.body.uploadKey}`, bytes, { "content-type": "application/pdf" });
  expect(put.status).toBe(200);
  return presign.body.uploadKey;
}

describe("pdf planning", () => {
  it("splits a landscape spread among portrait pages", () => {
    const plan = plan_output_pages([
      [0, 0, 595, 842],
      [0, 0, 1190, 842],
      [0, 0, 595, 842],
    ]);
    expect(plan.map((p) => p.split)).toEqual(["full", "left", "right", "full"]);
  });

  it("does not split an all-landscape deck", () => {
    expect(plan_output_pages([[0, 0, 1000, 600], [0, 0, 1000, 600]]).every((p) => p.split === "full")).toBe(true);
  });

  it("maps link rects onto the right half of a spread", () => {
    const r = to_page_shape([830, 742, 1130, 802], [0, 0, 1190, 842], "right");
    expect(r?.x).toBeCloseTo((830 - 595) / 595, 3);
    expect(to_page_shape([830, 742, 1130, 802], [0, 0, 1190, 842], "left")).toBeNull();
  });
});

describe("publication flow", () => {
  it("uploads, converts, edits, publishes and serves a flipbook", async () => {
    const { c, ws } = await setup();
    const upload_key = await upload_pdf(c);

    const created = await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, { name: "Autumn 2026", uploadKey: upload_key });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ slug: "autumn-2026", status: "draft", processingStatus: "queued" });
    const id = created.body.id;

    // Upload keys are single-use.
    expect((await c.post(`/workspaces/${ws}/publications`, { name: "Again", uploadKey: upload_key })).status).toBe(400);

    await run_worker();

    const detail = await c.get<PublicationDetail>(`/publications/${id}`);
    expect(detail.body).toMatchObject({ processingStatus: "ready", pageCount: 4 });
    expect(detail.body.coverUrl).toMatch(/^\/api\/internal\/files\/pages\//);

    const pages = await c.get<EditorPage[]>(`/publications/${id}/pages`);
    expect(pages.body.map((p) => p.width)).toEqual([595, 595, 595, 595]);
    // PDF links became draft link hotspots (page 1, and the right half of the spread).
    expect(pages.body[0].overlays.items[0].action).toMatchObject({ type: "link", url: "https://shop.example/autumn" });
    expect(pages.body[2].overlays.items).toHaveLength(0);
    expect(pages.body[3].overlays.items[0].action).toMatchObject({ url: "https://shop.example/living" });

    // Page images are served.
    const img = await c.get(pages.body[1].images!.thumb);
    expect(img.status).toBe(200);

    // Draft is hidden from the public.
    const anon = new TestClient();
    expect((await anon.get(`/v/${ws}/autumn-2026/manifest`)).status).toBe(404);

    // Save hotspots with optimistic concurrency.
    const overlays = {
      schemaVersion: 1,
      items: [{ id: "p1", shape: { kind: "rect", x: 0.1, y: 0.1, w: 0.3, h: 0.3 }, action: { type: "product", skus: ["KT-1"] } }],
    };
    expect((await c.request("PUT", `/publications/${id}/pages/2/overlays`, { version: 0, overlays })).status).toBe(200);
    expect((await c.request("PUT", `/publications/${id}/pages/2/overlays`, { version: 0, overlays })).status).toBe(409);

    // Go live -> first snapshot is published automatically.
    const live = await c.post<PublicationDetail>(`/publications/${id}/status`, { status: "live" });
    expect(live.body).toMatchObject({ status: "live", publishedVersion: 1, hasUnpublishedChanges: false });

    const manifest = await anon.get<ViewerManifest>(`/v/${ws}/autumn-2026/manifest`);
    expect(manifest.status).toBe(200);
    expect(manifest.body.version).toBe(1);
    expect(manifest.body.pages[1]).toMatchObject({ pageNumber: 2, thumb: expect.stringContaining("thumb.webp") });
    const chunk = async () => (await anon.get<ViewerPagesChunk>(`/v/${ws}/autumn-2026/pages?from=1&count=24&v=${Date.now()}`)).body;
    expect((await chunk()).pages[1].overlays.items[0].id).toBe("p1");
    expect((await anon.get<ViewerPagesChunk>(`/v/${ws}/autumn-2026/pages?from=2&count=1`)).body.pages.map((p) => p.pageNumber)).toEqual([2]);
    expect((await anon.get(`/v/${ws}/autumn-2026/pages?from=1&preview=1`)).status).toBe(200); // preview ignored for readers

    // Later edits do not reach readers until published again.
    await c.request("PUT", `/publications/${id}/pages/2/overlays`, { version: 1, overlays: { schemaVersion: 1, items: [] } });
    expect((await c.get<PublicationDetail>(`/publications/${id}`)).body.hasUnpublishedChanges).toBe(true);
    expect((await chunk()).pages[1].overlays.items).toHaveLength(1);
    const v2 = await c.post<PublicationDetail>(`/publications/${id}/publish`);
    expect(v2.body.publishedVersion).toBe(2);
    expect((await chunk()).pages[1].overlays.items).toHaveLength(0);

    // Search uses the extracted text.
    const hits = await anon.get<{ pageNumber: number }[]>(`/v/${ws}/autumn-2026/search?q=kitchen`);
    expect(hits.body.map((h) => h.pageNumber)).toEqual([2]);

    // Archived publications disappear from the default list and from readers.
    await c.post(`/publications/${id}/status`, { status: "archived" });
    expect((await c.get<Paged<PublicationSummary>>(`/workspaces/${ws}/publications`)).body.items).toHaveLength(0);
    expect((await c.get<Paged<PublicationSummary>>(`/workspaces/${ws}/publications?status=archived`)).body.items).toHaveLength(1);
    expect((await anon.get(`/v/${ws}/autumn-2026/manifest`)).status).toBe(404);

    expect((await c.del(`/publications/${id}`)).status).toBe(204);
    expect((await c.get(`/publications/${id}`)).status).toBe(404);
  });

  it("rejects non-PDF uploads and invalid hotspot targets", async () => {
    const { c, ws } = await setup();
    const presign = await c.post<PresignResponse>("/uploads/presign", { fileName: "x.pdf", contentType: "application/pdf", size: 10 });
    const bad = await c.request("PUT", `/uploads/${presign.body.uploadKey}`, new Uint8Array(Buffer.from("not a pdf at all")));
    expect(bad.status).toBe(400);

    const id = (await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, { name: "B", uploadKey: await upload_pdf(c) })).body.id;
    expect((await c.post(`/publications/${id}/status`, { status: "live" })).status).toBe(409); // not converted yet
    await run_worker();
    const jump = { schemaVersion: 1, items: [{ id: "j", shape: { kind: "rect", x: 0, y: 0, w: 0.1, h: 0.1 }, action: { type: "page", page: 99 } }] };
    expect((await c.request("PUT", `/publications/${id}/pages/1/overlays`, { version: 0, overlays: jump })).status).toBe(400);
  });

  it("keeps other users out", async () => {
    const { c, ws } = await setup();
    const id = (await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, { name: "Private", uploadKey: await upload_pdf(c) })).body.id;
    const stranger = new TestClient();
    await stranger.signup("Stranger");
    expect((await stranger.get(`/publications/${id}`)).status).toBe(404);
    expect((await stranger.del(`/publications/${id}`)).status).toBe(404);
    // and cannot use someone else's upload key
    const key = await upload_pdf(c);
    const sws = (await stranger.post<WorkspaceResponse>("/workspaces", { name: "S" })).body.workspace.slug;
    expect((await stranger.post(`/workspaces/${sws}/publications`, { name: "Steal", uploadKey: key })).status).toBe(400);
  });
});
