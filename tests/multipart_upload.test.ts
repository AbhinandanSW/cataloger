import { existsSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type { MultipartUploadResponse, PublicationSummary, WorkspaceResponse } from "@/types/api";
import { local_path } from "@/server/services/storage";
import { sweep_stale_multipart_uploads } from "@/server/services/multipart";
import { drain_jobs } from "@/worker/jobs";
import { TestClient } from "./apiClient";
import { make_test_pdf } from "./fixtures/pdf";

type ErrorBody = { error: { code: string; message: string } };

afterEach(() => {
  delete process.env.UPLOAD_PART_MB;
});

/** A PDF a bit over two 5 MB parts: the test PDF padded with a comment after %%EOF. */
function big_pdf(): Uint8Array {
  const pdf = make_test_pdf();
  const out = new Uint8Array(11 * 1024 * 1024 + 123);
  out.set(pdf);
  out.fill(0x25, pdf.byteLength); // "%%%…": PDF comment bytes after the end
  return out;
}

async function start(c: TestClient, bytes: Uint8Array) {
  const res = await c.post<MultipartUploadResponse>("/uploads/multipart", { fileName: "big.pdf", contentType: "application/pdf", size: bytes.byteLength });
  expect(res.status).toBe(201);
  return res.body;
}

const part = (bytes: Uint8Array, plan: MultipartUploadResponse, n: number) => bytes.subarray((n - 1) * plan.partSize, Math.min(bytes.byteLength, n * plan.partSize));

describe("uploads in parts", () => {
  it("receives parts in any order, resumes, joins them and converts the PDF", async () => {
    process.env.UPLOAD_PART_MB = "5";
    const c = new TestClient();
    await c.signup("Parts");
    const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: "Parts Co" })).body.workspace.slug;
    const bytes = big_pdf();
    const plan = await start(c, bytes);
    expect(plan).toMatchObject({ partSize: 5 * 1024 * 1024, partCount: 3, doneParts: [] });

    expect((await c.request("PUT", `/uploads/${plan.uploadKey}/parts/3`, part(bytes, plan, 3))).status).toBe(204);
    // A part cut short (a restart mid-part) is refused and not counted.
    const short = await c.request<ErrorBody>("PUT", `/uploads/${plan.uploadKey}/parts/1`, part(bytes, plan, 1).subarray(0, 1000));
    expect(short.status).toBe(400);
    expect((await c.request("PUT", `/uploads/${plan.uploadKey}/parts/1`, part(bytes, plan, 1))).status).toBe(204);

    // Not all there yet.
    const early = await c.post<ErrorBody>(`/uploads/${plan.uploadKey}/complete`);
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("parts_missing");

    // After a reload the browser asks what arrived and sends the rest.
    const resumed = (await c.get<MultipartUploadResponse>(`/uploads/${plan.uploadKey}/parts`)).body;
    expect(resumed.doneParts).toEqual([1, 3]);
    expect((await c.request("PUT", `/uploads/${plan.uploadKey}/parts/2`, part(bytes, plan, 2))).status).toBe(204);
    expect((await c.post(`/uploads/${plan.uploadKey}/complete`)).status).toBe(200);
    expect(existsSync(local_path(`uploads/${plan.uploadKey}.parts`))).toBe(false);

    // Someone else can't see or touch it.
    const other = new TestClient();
    await other.signup("Other");
    expect((await other.get(`/uploads/${plan.uploadKey}/parts`)).status).toBe(404);

    const pub = (await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, { name: "Big", uploadKey: plan.uploadKey })).body;
    await drain_jobs();
    expect((await c.get<{ processingStatus: string; pageCount: number }>(`/publications/${pub.id}`)).body).toMatchObject({ processingStatus: "ready", pageCount: 4 });
  });

  it("refuses a file that is not a PDF, and cancels and sweeps unfinished uploads", async () => {
    process.env.UPLOAD_PART_MB = "5";
    const c = new TestClient();
    await c.signup("Parts two");
    const junk = new Uint8Array(6 * 1024 * 1024).fill(0x41);
    const plan = await start(c, junk);
    await c.request("PUT", `/uploads/${plan.uploadKey}/parts/1`, part(junk, plan, 1));
    await c.request("PUT", `/uploads/${plan.uploadKey}/parts/2`, part(junk, plan, 2));
    const done = await c.post<ErrorBody>(`/uploads/${plan.uploadKey}/complete`);
    expect(done.status).toBe(400);
    expect(done.body.error.message).toContain("not a PDF");

    const cancelled = await start(c, big_pdf());
    await c.request("PUT", `/uploads/${cancelled.uploadKey}/parts/1`, part(big_pdf(), cancelled, 1));
    expect((await c.request("DELETE", `/uploads/${cancelled.uploadKey}`)).status).toBe(204);
    expect(existsSync(local_path(`uploads/${cancelled.uploadKey}.parts`))).toBe(false);

    const stale = await start(c, big_pdf());
    await c.request("PUT", `/uploads/${stale.uploadKey}/parts/1`, part(big_pdf(), stale, 1));
    expect(await sweep_stale_multipart_uploads(0)).toBeGreaterThanOrEqual(1);
    expect((await c.get(`/uploads/${stale.uploadKey}/parts`)).status).toBe(404);
  });

  it("refuses files over the 2 GB PDF limit", async () => {
    const c = new TestClient();
    await c.signup("Too big");
    const res = await c.post<ErrorBody>("/uploads/multipart", { fileName: "huge.pdf", contentType: "application/pdf", size: 2049 * 1024 * 1024 });
    expect(res.status).toBe(413);
  });
});
