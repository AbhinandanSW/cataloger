/**
 * Upload load test: `npm run load:uploads -- --users 10 --pdf local/test_pdfs/1000p-200mb.pdf`
 *
 * Signs up (or signs in) one test user per upload, each with its own workspace, then they all
 * upload at the same time through the real API (presign, PUT, create publication) and wait
 * for the conversion. Prints per upload: upload time, time to first page, time to done and
 * retries, plus the app's peak memory. `--small 5` adds 5 users uploading a 3-page PDF, to
 * check that small uploads are not stuck behind big ones. Run it against `npm run dev:local`.
 *
 * Options: --users N (default 1), --pdf <file> (required when --users > 0), --small N,
 * --timeout <minutes> (default 60), --url http://localhost:3000.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { make_test_pdf } from "@/tests/fixtures/pdf";
import type { JobsStatusResponse, ProgressResponse } from "@/types/api";
import { DEMO_LOGIN, LocalApi, app_url, cli_arg } from "./local_api";

const users = Number(cli_arg("users") ?? 1);
const small = Number(cli_arg("small") ?? 0);
const big_pdf = cli_arg("pdf");
const timeout_ms = Number(cli_arg("timeout") ?? 60) * 60_000;
const PASSWORD = "load-test-password"; // local test accounts only

type Result = {
  label: string;
  upload_s?: number;
  first_page_s?: number;
  done_s?: number;
  pages?: number;
  retries: number;
  error?: string;
};

const seconds = (from: number) => Math.round((Date.now() - from) / 100) / 10;

/** A test user with its own workspace (reused on later runs). Returns the signed-in client and workspace slug. */
async function test_user(kind: string, i: number): Promise<{ api: LocalApi; ws: string }> {
  const api = new LocalApi(app_url());
  const slug = `load-${kind}-${i}`;
  await api.sign_up_or_log_in(`${slug}@flipbook.local`, PASSWORD, `Load ${kind} ${i}`);
  const workspaces = await api.get<{ slug: string }[]>("/workspaces");
  if (!workspaces.some((w) => w.slug === slug)) await api.post("/workspaces", { name: `Load test ${kind} ${i}`, slug });
  return { api, ws: slug };
}

async function one_upload(kind: string, i: number, file: string, started: number): Promise<Result> {
  const result: Result = { label: `${kind} #${i}`, retries: 0 };
  try {
    const { api, ws } = await test_user(kind, i);
    const t0 = Date.now();
    const upload_key = await api.upload_file(file, "application/pdf");
    const pub = await api.post<{ id: string }>(`/workspaces/${ws}/publications`, { name: `${path.basename(file)} ${new Date().toISOString()}`, uploadKey: upload_key });
    result.upload_s = seconds(t0);

    let last_error: string | null = null;
    while (Date.now() - started < timeout_ms) {
      const p = await api.get<ProgressResponse>(`/publications/${pub.id}/progress`);
      if (p.processingError && p.processingError !== last_error && p.processingError.startsWith("Retrying")) result.retries++;
      last_error = p.processingError;
      if (result.first_page_s === undefined && p.processingProgress > 0) result.first_page_s = seconds(t0);
      if (p.processingStatus === "ready") {
        result.done_s = seconds(t0);
        result.pages = p.pageCount;
        return result;
      }
      if (p.processingStatus === "failed") throw new Error(p.processingError ?? "conversion failed");
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error("timed out");
  } catch (err) {
    result.error = err instanceof Error ? err.message : String(err);
    return result;
  }
}

function small_pdf(): string {
  const dir = path.join("local", "test_pdfs");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "small-3p.pdf");
  writeFileSync(file, make_test_pdf());
  return file;
}

async function main() {
  if (users > 0 && !big_pdf) throw new Error("Pass --pdf <file> (make one with npm run make:pdf).");

  // The admin view starts the app's memory sampler before the uploads begin.
  const admin = new LocalApi(app_url());
  await admin.log_in(DEMO_LOGIN.email, DEMO_LOGIN.password);
  const before = await admin.get<JobsStatusResponse>("/admin/jobs");

  console.log(`Load test: ${users} × ${big_pdf ?? "-"}${small ? ` + ${small} × small PDF` : ""} against ${app_url()}`);
  const started = Date.now();
  const small_file = small > 0 ? small_pdf() : "";
  const results = await Promise.all([
    ...Array.from({ length: users }, (_, i) => one_upload("big", i + 1, big_pdf!, started)),
    ...Array.from({ length: small }, (_, i) => one_upload("small", i + 1, small_file, started)),
  ]);
  const after = await admin.get<JobsStatusResponse>("/admin/jobs");

  const cell = (v: number | undefined) => (v === undefined ? "-" : `${v}s`).padEnd(10);
  console.log(`\n  ${"upload".padEnd(10)} ${"sent".padEnd(10)} ${"1st page".padEnd(10)} ${"done".padEnd(10)} ${"pages".padEnd(7)} retries`);
  for (const r of results) {
    console.log(`  ${r.label.padEnd(10)} ${cell(r.upload_s)} ${cell(r.first_page_s)} ${cell(r.done_s)} ${String(r.pages ?? "-").padEnd(7)} ${r.retries}${r.error ? `  ✖ ${r.error}` : ""}`);
  }
  const failed = results.filter((r) => r.error).length;
  console.log(
    `\n  total ${seconds(started)}s · ${results.length - failed}/${results.length} done · app memory ${before.memory.rssMb} → peak ${after.memory.peakRssMb} MB`,
  );
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error && err.message.includes("fetch failed") ? `The app is not running at ${app_url()} (start it with npm run dev:local).` : err);
  process.exit(1);
});
