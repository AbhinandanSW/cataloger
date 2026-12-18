import { and, asc, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import type { EditorPage, PresignResponse, PublicationDetail, PublicationSummary, WorkspaceResponse } from "@/types/api";
import { db, schema } from "@/server/db/client";
import { drain_jobs, handlers } from "@/worker/jobs";
import { claim_next_job, complete_job } from "@/worker/queue";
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
const pages_titled = (titles: string[]): TestPage[] => titles.map((text) => ({ w: 595, h: 842, text }));

afterEach(() => {
  delete process.env.PDF_CHUNK_PAGES;
});

async function team() {
  const c = new TestClient();
  await c.signup("Chunky");
  const ws = (await c.post<WorkspaceResponse>("/workspaces", { name: `Chunk ${crypto.randomUUID().slice(0, 6)}` })).body.workspace.slug;
  const upload = async (pages: TestPage[]) => {
    const bytes = make_test_pdf(pages);
    const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: "c.pdf", contentType: "application/pdf", size: bytes.byteLength });
    await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes);
    return pre.body.uploadKey;
  };
  const create = async (pages: TestPage[]) =>
    (
      await c.post<PublicationSummary>(`/workspaces/${ws}/publications`, {
        name: `Pub ${crypto.randomUUID().slice(0, 6)}`,
        uploadKey: await upload(pages),
        autoHotspots: { links: true, urls: true, products: false },
      })
    ).body;
  return { c, ws, upload, create };
}

/** Page texts in page order, straight from the database. */
async function texts(publication_id: string) {
  const rows = await db
    .select({ text: schema.publication_pages.text })
    .from(schema.publication_pages)
    .where(eq(schema.publication_pages.publicationId, publication_id))
    .orderBy(asc(schema.publication_pages.pageNumber));
  return rows.map((r) => r.text?.split("\n")[0] ?? "");
}

const summary = (pages: EditorPage[]) =>
  pages.map((p) => [p.pageNumber, p.width, p.height, p.overlays.items.map((h) => (h.action.type === "link" ? h.action.url : h.action.type)).sort()]);

const runs_of = (publication_id: string) => db.select().from(schema.pdf_runs).where(eq(schema.pdf_runs.publicationId, publication_id));

describe("chunked PDF conversion", () => {
  it("gives the same pages, text and hotspots in chunks as in one piece, and finalizes once", async () => {
    const { c, create } = await team();
    process.env.PDF_CHUNK_PAGES = "4"; // 12 source pages: 3 chunks, the spread in the last one
    const chunked = await create(PAGES);
    await drain_jobs();
    process.env.PDF_CHUNK_PAGES = "100";
    const whole = await create(PAGES);
    await drain_jobs();

    const detail = (await c.get<PublicationDetail>(`/publications/${chunked.id}`)).body;
    expect(detail).toMatchObject({ processingStatus: "ready", pageCount: 13, processingProgress: 13 });
    const chunked_pages = (await c.get<EditorPage[]>(`/publications/${chunked.id}/pages`)).body;
    const whole_pages = (await c.get<EditorPage[]>(`/publications/${whole.id}/pages`)).body;
    expect(summary(chunked_pages)).toEqual(summary(whole_pages));
    expect(await texts(chunked.id)).toEqual(await texts(whole.id));
    expect(chunked_pages.every((p) => p.images?.thumb)).toBe(true);

    const [run] = await runs_of(chunked.id);
    expect(run).toMatchObject({ chunksTotal: 3, chunksDone: 3, status: "done", sourcePageCount: 12 });
    expect([...run.doneChunks].sort()).toEqual([0, 1, 2]);
    const finalizes = await db.select().from(schema.jobs).where(eq(schema.jobs.type, "pdf.finalize"));
    expect(finalizes.filter((j) => j.payload.runId === run.id)).toHaveLength(1);
    // A PDF that fits in one chunk is converted by its first job alone.
    expect((await runs_of(whole.id))[0]).toMatchObject({ chunksTotal: 1, status: "done" });
  }, 120_000);

  it("inserts pages converted in chunks at the right place", async () => {
    const { c, upload, create } = await team();
    const pub = await create(pages_titled(["One", "Two", "Three"]));
    await drain_jobs();

    process.env.PDF_CHUNK_PAGES = "2";
    const res = await c.post(`/publications/${pub.id}/pages/insert`, { uploadKey: await upload(pages_titled(["A", "B", "C", "D", "E"])), after: 1 });
    expect(res.status).toBeLessThan(300);
    await drain_jobs();

    expect(await texts(pub.id)).toEqual(["One", "A", "B", "C", "D", "E", "Two", "Three"]);
    expect((await c.get<PublicationDetail>(`/publications/${pub.id}`)).body).toMatchObject({ processingStatus: "ready", pageCount: 8 });
  }, 60_000);

  it("trims pages when a shorter PDF replaces the old one", async () => {
    const { c, upload, create } = await team();
    process.env.PDF_CHUNK_PAGES = "4";
    const pub = await create(PAGES);
    await drain_jobs();
    await c.post(`/publications/${pub.id}/replace-pdf`, { uploadKey: await upload(pages_titled(["New 1", "New 2", "New 3", "New 4", "New 5"])) });
    await drain_jobs();

    expect(await texts(pub.id)).toEqual(["New 1", "New 2", "New 3", "New 4", "New 5"]);
    expect((await c.get<PublicationDetail>(`/publications/${pub.id}`)).body).toMatchObject({ processingStatus: "ready", pageCount: 5 });
  }, 60_000);

  it("stops the chunks of a run that a newer upload superseded", async () => {
    const { c, upload, create } = await team();
    process.env.PDF_CHUNK_PAGES = "4";
    const pub = await create(PAGES);

    // Plan the first run and convert one of its three chunks, then upload a new PDF.
    for (const type of ["pdf.process", "pdf.chunk"]) {
      const job = (await claim_next_job())!;
      expect(job.type).toBe(type);
      await complete_job(job, await handlers[job.type](job));
    }
    // Runs over 100 pages queue their chunks at normal priority, behind a newer upload's first step.
    await db.update(schema.jobs).set({ priority: 1 }).where(and(eq(schema.jobs.type, "pdf.chunk"), eq(schema.jobs.status, "queued")));
    await db.update(schema.publications).set({ processingStatus: "ready" }).where(eq(schema.publications.id, pub.id));
    await c.post(`/publications/${pub.id}/replace-pdf`, { uploadKey: await upload(pages_titled(["Fresh 1", "Fresh 2"])) });
    await drain_jobs();

    expect(await texts(pub.id)).toEqual(["Fresh 1", "Fresh 2"]);
    const runs = await runs_of(pub.id);
    expect(runs.map((r) => r.status).sort()).toEqual(["done", "superseded"]);
    const skipped = await db
      .select({ result: schema.jobs.result })
      .from(schema.jobs)
      .where(and(eq(schema.jobs.type, "pdf.chunk"), eq(schema.jobs.status, "done")));
    expect(skipped.filter((j) => j.result?.skipped === "superseded")).toHaveLength(2);
  }, 60_000);
});
