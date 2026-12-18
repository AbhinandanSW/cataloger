import { afterAll, describe, expect, it } from "vitest";
import type { EditorPage, PresignResponse, PublicationSummary, WorkspaceResponse } from "@/types/api";
import { start_fake_supabase } from "./fixtures/fakeSupabaseStorage";
import { make_test_pdf } from "./fixtures/pdf";

// Storage is chosen when the storage module loads, so configure it before importing anything
// that uses it (hence the dynamic imports below).
const supa = await start_fake_supabase("sb_secret_test");
process.env.NEXT_PUBLIC_SUPABASE_URL = supa.url;
process.env.SUPABASE_SECRET_KEY = "sb_secret_test";
process.env.PDF_WORKERS = "2";

const { TestClient } = await import("./apiClient");
const { drain_jobs } = await import("@/worker/jobs");

afterAll(async () => {
  await supa.close();
  for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY", "PDF_WORKERS"]) delete process.env[k];
});

describe("Supabase Storage (URL + secret key only)", () => {
  it("creates the bucket, takes direct uploads, converts, serves public images and cleans up", async () => {
    const c = new TestClient();
    await c.signup("Supa");
    const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: "Supa" })).body.workspace.slug;
    const bytes = make_test_pdf(Array.from({ length: 10 }, (_, i) => ({ w: 595, h: 842, text: `Page ${i + 1}` })));

    const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: "a.pdf", contentType: "application/pdf", size: bytes.byteLength });
    expect(pre.status).toBe(201);
    expect(supa.buckets.get("flipbook-files")).toEqual({ public: true });
    expect(pre.body.uploadUrl).toMatch(new RegExp(`^${supa.url}/storage/v1/object/upload/sign/flipbook-files/uploads/.+token=`));
    // The browser uploads with the signed link: no key involved.
    const put = await fetch(pre.body.uploadUrl, { method: "PUT", body: bytes as BodyInit, headers: { "content-type": "application/pdf" } });
    expect(put.status).toBe(200);

    const pub = await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, { name: "Supa", uploadKey: pre.body.uploadKey });
    expect(pub.status).toBe(201);
    await drain_jobs();

    const pages = (await c.get<EditorPage[]>(`/publications/${pub.body.id}/pages`)).body;
    expect(pages).toHaveLength(10);
    const md = pages[0].images!.md;
    expect(md).toMatch(new RegExp(`^${supa.url}/storage/v1/object/public/flipbook-files/pages/`));
    expect((await fetch(md)).headers.get("content-type")).toBe("image/webp");
    expect([...supa.objects.keys()].some((k) => k.includes("/uploads/") && k.endsWith(".bin"))).toBe(false);

    // Private files: the API redirects to a signed link.
    const pdf_key = [...supa.objects.keys()].map((k) => k.replace(/^flipbook-files\//, "")).find((k) => k.endsWith(".pdf"));
    expect(pdf_key).toBeTruthy();
    const file = await c.request("GET", `/files/${pdf_key}`);
    expect(file.status).toBe(302);

    // Deleting the publication removes its page images (nested folder listing).
    expect((await c.del(`/publications/${pub.body.id}`)).status).toBe(204);
    await drain_jobs();
    expect([...supa.objects.keys()].some((k) => k.startsWith(`flipbook-files/pages/${pub.body.id}/`))).toBe(false);
  }, 120_000);

  it("refuses files over Supabase Free's 50 MB before uploading", async () => {
    const c = new TestClient();
    await c.signup("Supa Big");
    const pre = await c.post("/uploads/presign", { fileName: "big.pdf", contentType: "application/pdf", size: 60 * 1024 * 1024 });
    expect(pre.status).toBe(413);
    expect(JSON.stringify(pre.body)).toContain("50");
  });
});
