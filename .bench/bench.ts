import os from "node:os";
import path from "node:path";
import { rmSync } from "node:fs";

// Throwaway database + storage, like the tests.
const tmp = path.join(os.tmpdir(), `flipbook-bench-${process.pid}`);
process.env.DATABASE_PATH = tmp + ".db";
process.env.STORAGE_DIR = tmp + "-storage";

const pagesArg = Number(process.argv[2] ?? 1000);
const workersArg = process.argv[3] ?? "0";

async function main() {
  const { runMigrations } = await import("../db/migrate");
  await runMigrations();
  const { TestClient } = await import("../tests/apiClient");
  const { makeTestPdf } = await import("../tests/fixtures/pdf");
  const { drainJobs } = await import("../workers/handlers");

  const c = new TestClient();
  await c.signup("Bench");
  const ws = ((await c.post("/workspaces", { name: "Bench" })).body as { workspace: { slug: string } }).workspace.slug;
  const pages = Array.from({ length: pagesArg }, (_, i) => ({
    w: 595,
    h: 842,
    text: `Catalog page ${i + 1}`,
    images: [[60, 420, 220, 220], [320, 420, 220, 220]] as [number, number, number, number][],
    lines: [{ x: 60, y: 400, text: `Item KT-${1000 + i}  www.shop.example/p${i}` }],
  }));
  const bytes = makeTestPdf(pages);
  const pre = (await c.post("/uploads/presign", { fileName: "big.pdf", contentType: "application/pdf", size: bytes.byteLength })).body as { uploadKey: string };
  await c.request("PUT", `/uploads/${pre.uploadKey}`, bytes);
  const pub = (await c.post(`/workspaces/${ws}/publications`, { name: "Big", uploadKey: pre.uploadKey, autoHotspots: { links: true, urls: true, products: false } })).body as { id: string };

  process.env.PDF_WORKERS = workersArg;
  const t = Date.now();
  await drainJobs();
  const secs = (Date.now() - t) / 1000;
  const detail = (await c.get(`/publications/${pub.id}`)).body as { pageCount: number; processingStatus: string };

  const tm = Date.now();
  const manifest = await c.request("GET", `/v/${ws}/big/manifest?preview=1`);
  const manifestMs = Date.now() - tm;
  const tc = Date.now();
  const chunk = await c.request("GET", `/v/${ws}/big/pages?from=481&preview=1`);
  const chunkMs = Date.now() - tc;
  console.log(
    JSON.stringify({
      pages: pagesArg,
      workers: workersArg,
      status: detail.processingStatus,
      pageCount: detail.pageCount,
      seconds: secs,
      perPageMs: Math.round((secs * 1000) / pagesArg),
      manifestKB: Math.round(JSON.stringify(manifest.body).length / 1024),
      manifestMs,
      chunkKB: Math.round(JSON.stringify(chunk.body).length / 1024),
      chunkMs,
    }),
  );
  const { sqlite } = await import("../db/client");
  sqlite.close();
  for (const s of ["", "-wal", "-shm"]) rmSync(tmp + ".db" + s, { force: true });
  rmSync(tmp + "-storage", { recursive: true, force: true });
}
main();
