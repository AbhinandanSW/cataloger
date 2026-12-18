import { describe, expect, it } from "vitest";
import type { EditorPage, PresignResponse, PublicationDetail, PublicationSummary, ViewerPagesChunk, WorkspaceResponse } from "@/types/api";
import type { Hotspot } from "@/types/overlay";
import { drain_jobs } from "@/worker/jobs";
import { TestClient } from "./apiClient";
import { make_test_pdf } from "./fixtures/pdf";

const portrait = (text: string) => ({ w: 595, h: 842, text });

async function upload(c: TestClient, pages: string[]) {
  const bytes = make_test_pdf(pages.map(portrait));
  const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: "x.pdf", contentType: "application/pdf", size: bytes.byteLength });
  await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes);
  return pre.body.uploadKey;
}

async function setup() {
  const c = new TestClient();
  await c.signup("Editor");
  const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: "Pages" })).body.workspace.slug;
  const pub = (await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, { name: "Book", uploadKey: await upload(c, ["A", "B", "C", "D"]) })).body;
  await drain_jobs();
  return { c, ws, id: pub.id };
}

const get_pages = async (c: TestClient, id: string) => (await c.get<EditorPage[]>(`/publications/${id}/pages`)).body;
const jump = (id: string, page: number): Hotspot => ({ id, zIndex: 0, shape: { kind: "rect", x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, action: { type: "page", page } });
const product = (id: string, skus: string[]): Hotspot => ({ id, zIndex: 0, shape: { kind: "rect", x: 0.5, y: 0.5, w: 0.2, h: 0.2 }, action: { type: "product", skus, open: "overlay" } });

describe("page manager", () => {
  it("reorders and deletes pages; jumps, contents and product refs follow", async () => {
    const { c, id } = await setup();
    let pages = await get_pages(c, id);
    const [a, b, cc] = pages; // page D is left out of the new order below
    await c.put(`/publications/${id}/pages/1/overlays`, { overlays: { schemaVersion: 1, items: [jump("to-c", 3), jump("to-d", 4), product("multi", ["SKU-1", "SKU-2"])] }, version: a.overlaysVersion });
    expect(
      (
        await c.patch(`/publications/${id}`, {
          toc: [
            { id: "t1", title: "Intro", page: 1, level: 0 },
            { id: "t2", title: "Chapter C", page: 3, level: 0 },
            { id: "t3", title: "Section D", page: 4, level: 1 },
          ],
        })
      ).status,
    ).toBe(200);
    expect((await c.patch(`/publications/${id}`, { toc: [{ id: "x", title: "Too far", page: 9, level: 0 }] })).status).toBe(400);

    // New order C, A, B; D is deleted.
    expect((await c.post(`/publications/${id}/pages/reorder`, { order: [cc.id, cc.id] })).status).toBe(400);
    const res = await c.post<EditorPage[]>(`/publications/${id}/pages/reorder`, { order: [cc.id, a.id, b.id] });
    expect(res.status).toBe(200);
    pages = res.body;
    expect(pages.map((p) => p.id)).toEqual([cc.id, a.id, b.id]);
    expect(pages[1].overlaysVersion).toBeGreaterThan(a.overlaysVersion + 1); // editor must reload
    const moved = pages[1].overlays.items;
    expect(moved.find((h) => h.id === "to-c")?.action).toEqual({ type: "page", page: 1 });
    // D was deleted and nothing came after it: the jump goes to the page that was before it (C, now page 1).
    expect(moved.find((h) => h.id === "to-d")?.action).toEqual({ type: "page", page: 1 });

    const detail = (await c.get<PublicationDetail>(`/publications/${id}`)).body;
    expect(detail.pageCount).toBe(3);
    expect(detail.toc.map((e) => [e.title, e.page])).toEqual([
      ["Intro", 2],
      ["Chapter C", 1],
      ["Section D", 1],
    ]);
  });

  it("inserts the pages of another PDF at a position", async () => {
    const { c, id } = await setup();
    const before = await get_pages(c, id);
    expect((await c.post(`/publications/${id}/pages/insert`, { uploadKey: await upload(c, ["X", "Y"]), after: 9 })).status).toBe(400);
    const res = await c.post<PublicationDetail>(`/publications/${id}/pages/insert`, { uploadKey: await upload(c, ["X", "Y"]), after: 1 });
    expect(res.status).toBe(202);
    expect(res.body.processingStatus).toBe("queued");
    await drain_jobs();

    const after = await get_pages(c, id);
    expect(after).toHaveLength(6);
    expect(after[0].id).toBe(before[0].id);
    expect(after[3].id).toBe(before[1].id);
    expect(after.map((p) => p.pageNumber)).toEqual([1, 2, 3, 4, 5, 6]);
    expect((await c.get<PublicationDetail>(`/publications/${id}`)).body).toMatchObject({ pageCount: 6, processingStatus: "ready" });
  });

  it("replaces the PDF keeping hotspots by page number", async () => {
    const { c, id } = await setup();
    const pages = await get_pages(c, id);
    await c.put(`/publications/${id}/pages/2/overlays`, { overlays: { schemaVersion: 1, items: [product("p", ["SKU-9"])] }, version: pages[1].overlaysVersion });
    const res = await c.post<PublicationDetail>(`/publications/${id}/replace-pdf`, { uploadKey: await upload(c, ["N1", "N2"]) });
    expect(res.status).toBe(202);
    await drain_jobs();
    const now = await get_pages(c, id);
    expect(now).toHaveLength(2);
    expect(now[1].overlays.items.map((h) => h.id)).toEqual(["p"]);
  });

  it("duplicates, restores a version and imports hotspots", async () => {
    const { c, ws, id } = await setup();
    let pages = await get_pages(c, id);
    await c.put(`/publications/${id}/pages/1/overlays`, { overlays: { schemaVersion: 1, items: [product("v1", ["A-1", "A-2"])] }, version: pages[0].overlaysVersion });
    await c.post(`/publications/${id}/publish`);
    pages = await get_pages(c, id);
    await c.put(`/publications/${id}/pages/1/overlays`, { overlays: { schemaVersion: 1, items: [] }, version: pages[0].overlaysVersion });

    const restored = await c.post(`/publications/${id}/versions/1/restore`);
    expect(restored.status).toBe(200);
    pages = await get_pages(c, id);
    expect(pages[0].overlays.items.map((h) => h.id)).toEqual(["v1"]);

    const copy = await c.post<PublicationSummary>(`/publications/${id}/duplicate`, {});
    expect(copy.status).toBe(201);
    expect(copy.body).toMatchObject({ name: "Book (copy)", slug: "book-copy", status: "draft", pageCount: 4, processingStatus: "ready" });
    const copied = await get_pages(c, copy.body.id);
    expect(copied[0].overlays.items.map((h) => h.id)).toEqual(["v1"]);
    // The copy has its own image files.
    expect(copied[0].images?.md).toContain(copy.body.id);
    expect((await c.request("GET", copied[0].images!.md)).status).toBe(200);

    // Delete the hotspot in the copy, then import it back from the original.
    await c.put(`/publications/${copy.body.id}/pages/1/overlays`, { overlays: { schemaVersion: 1, items: [] }, version: copied[0].overlaysVersion });
    const imported = await c.post<{ copied: number }>(`/publications/${copy.body.id}/overlays/import`, { fromPublicationId: id });
    expect(imported.body.copied).toBe(1);

    const m = await c.get<ViewerPagesChunk>(`/v/${ws}/book-copy/pages?from=1&preview=1`);
    expect(m.body.pages[0].overlays.items[0].action).toMatchObject({ type: "product", skus: ["A-1", "A-2"] });
  });
});
