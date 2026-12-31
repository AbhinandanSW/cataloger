import { afterAll, describe, expect, it } from "vitest";
import type { EditorPage, PresignResponse, PublicationSummary, WorkspaceResponse } from "@/types/api";
import { start_fake_s3 } from "./fixtures/fakeS3";
import { make_test_pdf } from "./fixtures/pdf";

// Remote storage is chosen when the storage module loads, so configure it before importing
// anything that uses it (hence the dynamic imports below).
const s3 = await start_fake_s3("flipbook-test");
process.env.S3_ENDPOINT = s3.endpoint;
process.env.S3_BUCKET = "flipbook-test";
process.env.S3_ACCESS_KEY_ID = "test";
process.env.S3_SECRET_ACCESS_KEY = "test";
process.env.FILES_PUBLIC_URL = "https://files.example.test";
process.env.PDF_WORKERS = "2";

const { TestClient } = await import("./apiClient");
const { drain_jobs } = await import("@/worker/jobs");

afterAll(async () => {
  await s3.close();
  for (const k of ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "FILES_PUBLIC_URL", "PDF_WORKERS"]) delete process.env[k];
});

async function direct_upload(c: InstanceType<typeof TestClient>, bytes: Uint8Array, file_name = "a.pdf") {
  const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: file_name, contentType: "application/pdf", size: bytes.byteLength });
  expect(pre.status).toBe(201);
  // The browser PUTs straight to the bucket with the signed URL.
  expect(pre.body.uploadUrl).toMatch(new RegExp(`^${s3.endpoint}/flipbook-test/uploads/.+X-Amz-Signature=`));
  const put = await fetch(pre.body.uploadUrl, { method: "PUT", body: bytes as BodyInit, headers: { "content-type": "application/pdf" } });
  expect(put.status).toBe(200);
  return pre.body.uploadKey;
}

describe("remote (S3/R2) storage", () => {
  it("uploads straight to the bucket, converts there and serves page images from the CDN URL", async () => {
    const c = new TestClient();
    await c.signup("Remote");
    const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: "Remote" })).body.workspace.slug;
    const pages = Array.from({ length: 10 }, (_, i) => ({ w: 595, h: 842, text: `Page ${i + 1}` }));
    const upload_key = await direct_upload(c, make_test_pdf(pages));

    const pub = await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, { name: "Remote", uploadKey: upload_key });
    expect(pub.status).toBe(201);
    await drain_jobs();

    const list = (await c.get<EditorPage[]>(`/publications/${pub.body.id}/pages`)).body;
    expect(list).toHaveLength(10);
    expect(list[0].images?.md).toMatch(/^https:\/\/files\.example\.test\/pages\//);
    // Page images are in the bucket, and the uploaded file was moved out of uploads/.
    const keys = [...s3.objects.keys()];
    expect(keys.filter((k) => k.startsWith(`pages/${pub.body.id}/`)).length).toBeGreaterThanOrEqual(40);
    expect(keys.some((k) => k.startsWith("uploads/") && k.endsWith(".bin"))).toBe(false);
    expect(s3.objects.get(keys.find((k) => k.endsWith("-md.webp"))!)?.type).toBe("image/webp");

    // Through the API: page images redirect to a short-lived signed URL (for the team while it
    // is a draft), and the PDF itself has no address at all.
    const image = keys.find((k) => k.endsWith("-md.webp"))!;
    expect((await c.request("GET", `/files/${image}`)).status).toBe(302);
    expect((await new TestClient().request("GET", `/files/${image}`)).status).toBe(404);
    expect((await c.request("GET", `/files/${keys.find((k) => k.endsWith(".pdf"))}`)).status).toBe(404);

    // Deleting the publication removes its files from the bucket.
    expect((await c.del(`/publications/${pub.body.id}`)).status).toBe(204);
    await drain_jobs();
    expect([...s3.objects.keys()].some((k) => k.startsWith(`pages/${pub.body.id}/`))).toBe(false);
  }, 120_000);

  it("rejects a direct upload that is not a PDF, and one that never arrived", async () => {
    const c = new TestClient();
    await c.signup("Remote Bad");
    const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: "Remote bad" })).body.workspace.slug;
    const fake = await direct_upload(c, new Uint8Array(Buffer.from("hello, not a pdf")));
    const bad = await c.post(`/workspaces/${ws}/publications`, { name: "Bad", uploadKey: fake });
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).toContain("not a PDF");

    const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: "x.pdf", contentType: "application/pdf", size: 100 });
    const missing = await c.post(`/workspaces/${ws}/publications`, { name: "Missing", uploadKey: pre.body.uploadKey });
    expect(missing.status).toBe(400);
  });
});
