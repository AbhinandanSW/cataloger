import sharp from "sharp";
import { describe, expect, it } from "vitest";
import type { AssetItem, EditorPage, PresignResponse, PublicationSummary, ViewerPagesChunk, WorkspaceResponse } from "@/types/api";
import { get_file } from "@/server/services/storage";
import { drain_jobs } from "@/worker/jobs";
import { TestClient } from "./apiClient";
import { make_test_pdf } from "./fixtures/pdf";

async function upload_bytes(c: TestClient, bytes: Uint8Array, file_name: string, contentType: string) {
  const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: file_name, contentType, size: bytes.byteLength });
  expect(pre.status).toBe(201);
  expect((await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes)).status).toBe(200);
  return pre.body.uploadKey;
}

const png = async (w: number, h: number) =>
  new Uint8Array(await sharp({ create: { width: w, height: h, channels: 3, background: { r: 20, g: 128, b: 60 } } }).png().toBuffer());

describe("media library", () => {
  it("uploads images and videos, serves sizes, and protects assets in use", async () => {
    const c = new TestClient();
    await c.signup("Media");
    const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: "Media Co" })).body.workspace.slug;

    const image = await c.post<AssetItem>(`/workspaces/${ws}/assets`, { uploadKey: await upload_bytes(c, await png(3000, 1500), "sofa.png", "image/png") });
    expect(image.status).toBe(201);
    expect(image.body).toMatchObject({ kind: "image", fileName: "sofa.png", width: 3000, height: 1500 });
    // Readers get a WebP of at most 2000 px, never the original.
    const display = await c.request("GET", image.body.url);
    expect(display.status).toBe(200);
    const meta = await sharp(await get_file(image.body.url.replace("/api/internal/files/", ""))).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 2000, 1000]);

    // Not an image at all -> 400, nothing left behind.
    const junk = await c.post(`/workspaces/${ws}/assets`, { uploadKey: await upload_bytes(c, new Uint8Array([1, 2, 3, 4]), "x.png", "image/png") });
    expect(junk.status).toBe(400);

    const video = await c.post<AssetItem>(`/workspaces/${ws}/assets`, {
      uploadKey: await upload_bytes(c, new Uint8Array(Buffer.from("fake mp4 bytes for the test")), "clip.mp4", "video/mp4"),
    });
    expect(video.body).toMatchObject({ kind: "video", thumbUrl: null });
    const ranged = await c.request("GET", video.body.url, undefined, { range: "bytes=5-7" });
    expect(ranged.status).toBe(206);

    expect((await c.get<AssetItem[]>(`/workspaces/${ws}/assets?kind=image`)).body.map((a) => a.id)).toEqual([image.body.id]);
    expect((await c.get<AssetItem[]>(`/workspaces/${ws}/assets?q=clip`)).body.map((a) => a.id)).toEqual([video.body.id]);
    expect((await c.patch<AssetItem>(`/assets/${image.body.id}`, { fileName: "Living room" })).body.fileName).toBe("Living room");

    // Use the image in a slideshow hotspot; the viewer manifest resolves it.
    const bytes = make_test_pdf();
    const pdf_key = await upload_bytes(c, bytes, "c.pdf", "application/pdf");
    const pub = (await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, { name: "Media", uploadKey: pdf_key })).body;
    await drain_jobs();
    const pages = (await c.get<EditorPage[]>(`/publications/${pub.id}/pages`)).body;
    const save = await c.put(`/publications/${pub.id}/pages/2/overlays`, {
      version: pages[1].overlaysVersion,
      overlays: {
        schemaVersion: 1,
        items: [
          { id: "s1", zIndex: 0, shape: { kind: "rect", x: 0.1, y: 0.1, w: 0.4, h: 0.3 }, action: { type: "slideshow", assetIds: [image.body.id], intervalMs: 3000 } },
          { id: "v1", zIndex: 0, shape: { kind: "rect", x: 0.5, y: 0.5, w: 0.3, h: 0.2 }, action: { type: "video", source: "upload", assetId: video.body.id, display: "popup", autoplay: false } },
        ],
      },
    });
    expect(save.status).toBe(200);
    const manifest = (await c.get<ViewerPagesChunk>(`/v/${ws}/media/pages?from=1&preview=1`)).body;
    expect(manifest.assets[image.body.id]).toMatchObject({ kind: "image", url: image.body.url });
    expect(manifest.assets[video.body.id]).toMatchObject({ kind: "video" });

    const blocked = await c.del(`/assets/${image.body.id}`);
    expect(blocked.status).toBe(409);
    expect(JSON.stringify(blocked.body)).toContain("Media");

    // Another workspace cannot touch it.
    const other = new TestClient();
    await other.signup("Other");
    expect((await other.del(`/assets/${video.body.id}`)).status).toBe(404);

    // Remove the hotspots, then deleting works and the files are gone.
    const fresh = (await c.get<EditorPage[]>(`/publications/${pub.id}/pages`)).body;
    await c.put(`/publications/${pub.id}/pages/2/overlays`, { version: fresh[1].overlaysVersion, overlays: { schemaVersion: 1, items: [] } });
    expect((await c.del(`/assets/${image.body.id}`)).status).toBe(204);
    expect((await c.request("GET", image.body.url)).status).toBe(404);
  });
});
