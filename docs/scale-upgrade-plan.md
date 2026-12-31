# Scale upgrade plan (local first)

> Describes the earlier cloud design (Postgres, separate worker, cloud storage). The app now runs as one
> process with SQLite: see [deploy.md](deploy.md). Kept for reference.

Status: **all phases done for the local product** (see below). The cloud items in Phase 3 are not needed locally and stay open.

Goal: handle many users uploading 1,000+ page, 1 GB+ PDFs at the same time, without one
upload blocking others, without running out of memory, and without losing work on a crash.

**Rule for every phase: it must run and be testable on this laptop with `npm run dev:local`
and nothing else installed** (no Docker, no qpdf, no Supabase, no R2, no Cloudflare).
Cloud-only pieces are collected in the last phase, "Go live", and are switched on by env
vars, so the same code runs locally and in production.

---

## How local works today (and the gaps)

| Piece | Today | Gap |
|---|---|---|
| Database | PGlite in `local/db` when `DATABASE_URL` is unset; the worker then runs inside `next dev` (`instrumentation.ts`) | Your `.env` sets `DATABASE_URL`, `SUPABASE_*` and `WORKER_WAKE_URL`, so `npm run dev` actually talks to Supabase and the Cloudflare worker. There is no one-command fully local mode. |
| Storage | `local/storage` folder when no S3/Supabase env | No multipart upload path. |
| Worker | One job loop, one job at a time | No way to see parallel/fair behaviour locally. |
| Test data | Small fixtures in `tests/fixtures` | No 1,000-page / 1 GB PDF, no way to fire 10 uploads at once. |
| Tools | `node` only (no Docker, no qpdf on this machine) | Anything needing a native binary must be optional. |

---

## Phase L — Local toolkit (≈ 1 day, first)

Makes every later phase quick to try.

| # | Change | Files |
|---|---|---|
| L.1 | **`npm run dev:local`**: starts `next dev` with `DATABASE_URL`, `S3_*`, `SUPABASE_*`, `WORKER_WAKE_URL` blanked (Next does not override env vars that are already set), so it always uses PGlite + `./storage` + the in-process worker, whatever is in `.env`. Data stays in `local/db` and `local/storage`, so it never touches Supabase data. | `scripts/dev_local.mjs`, `package.json` — **done** |
| L.2 | **`WORKER_CONCURRENCY`** (default 1 now, 3 locally): the worker runs N job loops at once in one process. With PGlite this is how we "simulate a pool of containers" locally; in production it is also how one bigger container uses its CPUs. | `worker/runner.ts` — **done** |
| L.3 | **Big test PDFs**: `npm run make:pdf -- --pages 1000 --mb 1000 --spreads` writes a PDF with photo-like pages (random noise images, text, some landscape spreads, link annotations) to `local/test_pdfs/`. Streamed to disk with JPEGs from sharp, so no download is needed and 1 GB files fit in memory. | `scripts/make_big_pdf.ts` — **done** |
| L.4 | **Load test**: `npm run load:uploads -- --users 10 --pdf local/test_pdfs/1000p-200mb.pdf` signs up (or in) one test user per upload, each with its own workspace,, uploads at the same time through the real API, and prints per-upload: upload time, time to first page, time to done, retries, and the worker's peak memory. Also `--small 5` to add small uploads and check they aren't blocked. | `scripts/load_uploads.ts`, `scripts/local_api.ts` — **done** |
| L.5 | **`npm run jobs`**: prints the queue (by status and type, then each job with workspace, PDF progress, running time, attempts) and the app's memory. `--watch` refreshes every second. The embedded database belongs to the running app, so it asks the app: `GET /api/internal/admin/jobs` (platform admins only). Priority and `pdf_runs` come with Phase 1. | `scripts/jobs_status.ts`, `server/api/internal/admin/jobs.ts` — **done** |
| L.6 | **Crash test switch**: `WORKER_CRASH_AFTER_PAGES=300` (dev only) kills the worker mid-job so retry/heartbeat behaviour can be seen locally. | `worker/jobs/pdf/process_pdf.ts` — **done** |

Local check: `npm run dev:local`, `npm run make:pdf`, `npm run load:uploads -- --users 1` reproduces today's numbers. These become the baseline.

**Baseline (2026-12-18, this laptop, `dev:local`, 3 job loops, 4 PDF threads):**

| Upload | Sent | First page | Done | Pages |
|---|---|---|---|---|
| 1000 pages, 200 MB, 100 spreads | 8 s | 14.5 s | 542 s (≈ 2 pages/s) | 1,100 |
| 3-page PDF (×2, at the same time) | 0.7 s | 3.2 s | 6.6 s | 4 |

- App memory peaked at **3.6 GB** for one big PDF (the whole file is read into memory, and each PDF thread opens it again). Phase 1 should bring this down.
- Small uploads were not blocked, because the other 2 job loops picked them up.
- Crash test (`WORKER_CRASH_AFTER_PAGES=50`): after a restart the job stays `running` at 50/1,100 and is only requeued after the 15-minute stale timeout, then starts again from page 1. Phases 0.2 and 1 fix this.
- PDFs over 300 MB are refused with 413 (`max_upload_bytes`); raising that is Phase 2.

---

## Phase 0 — Correctness fixes (≈ 1 day)

| # | Change | Files | Local check |
|

**Done (2026-12-18).** What changed from the table above:

- 0.1: `worker/server.ts` runs schedules in their own `tick()`, next to any running jobs; `/tick` during `/run` no longer drops them. Stale-job recovery is now part of the schedules (every minute), and `drain()` runs `WORKER_CONCURRENCY` jobs at a time there too.
- 0.2: `worker/queue.ts` has `heartbeat()` (every 30 s) and fences `complete_job` / `fail_job` on status and attempt. A lease that has not been renewed for 2 minutes is requeued, and a job out of attempts fails along with its PDF. With the embedded database a job still marked running at start-up is requeued at once, since only one process can own that database.
- 0.3: `server/http/cache_headers.ts`. The manifest and archive use `s-maxage=60, stale-while-revalidate=86400`. Page chunks are `immutable` only when `&v=` is the version being served. Drafts, members and password-protected catalogs get `private, no-store`.
- 0.5: the `rate_limits` table (migration 0005) and `server/http/rate_limit.ts`. Sign-in counts only wrong passwords (10 per account, 50 per address, per 15 minutes). Two-step allows 15 wrong codes per account per 15 minutes across sign-ins. Beacons over 120 batches a minute per address are dropped quietly, never refused.
- Tests: `tests/queue.test.ts`, `tests/reader_cache.test.ts`, `tests/rate_limits.test.ts`.
- Local checks: the crashed 1,000-page job was requeued the moment the app restarted (it used to wait 15 minutes). A publish scheduled a minute ahead went live 7 s after its time while that job was converting.

---|---|---|---|
| 0.1 | **Schedules not blocked by a backlog.** Schedules run on their own timer, never inside the drain loop; fixes `/tick` during `/run` dropping schedules. | `worker/server.ts`, `worker/runner.ts` | Schedule a publish 1 min ahead while `load:uploads` runs; it goes live on time. |
| 0.2 | **Heartbeat + fencing.** Renew `locked_at` every 30 s; stale after 2 min (was 15). `complete_job`/`fail_job` only apply if the row is still `running` with the same `attempts`. | `worker/queue.ts`, `worker/runner.ts` | Unit tests + `WORKER_CRASH_AFTER_PAGES`. |
| 0.3 | **Reader cache headers.** Published public responses get `s-maxage` + `stale-while-revalidate`; versioned page chunks `immutable`; drafts/members/password stay `private, no-store`. (Read the Next 16 caching docs first.) | `server/api/internal/viewer/` | Test asserts headers. |
| 0.4 | **One catalog load per page view**: React `cache()` around `load_public_catalog`. | `server/services/seo.ts` | Query count log in dev. |
| 0.5 | **Shared rate limits** in a Postgres table (works on PGlite too), applied to password unlock, sign-in and analytics beacons. | `server/http/rate_limit.ts`, migration | Tests. |

---

## Phase 1 — Chunked PDF pipeline (≈ 1 week)

Upload becomes **inspect → many chunks → finalize**. Same total CPU, but small memory per
job, fair sharing, and a crash only repeats one chunk.

### 1.1 Schema (one migration)

```
jobs       + workspace_id uuid null, + priority smallint default 1  (0 interactive, 1 normal, 2 bulk)
           index (status, priority, run_at)
pdf_runs   id, publication_id, source_id, mode, insert_after, fresh_hotspots, detect jsonb,
           source_page_count, output_page_count, chunks_total, chunks_done, status, timestamps
publications + current_pdf_run_id   -- a newer upload supersedes an older run
rate_limits  (from 0.5)
```

### 1.2 Splitting without native tools

`splitPdf(file, pagesPerPart)` with two implementations behind one function:

- **mupdf (default, works everywhere, used locally)**: open once, copy page ranges into new
  documents (`graftPage`), write each part to disk, free the original. Peak memory is about
  2× the file once, only in the inspect job, and only one inspect runs per process at a time
  (a lock), so chunks never pay it.
- **qpdf (used automatically if the binary is on PATH; added to the production image in Go
  live)**: streams from disk, ~100 MB memory for any size.

Both are tested locally (qpdf test is skipped if not installed).

### 1.3 Jobs

- **`pdf.inspect`** (priority 0): stream the upload to a temp file (`downloadToFile`; local
  storage just uses the file path), split into ~50-page parts, read page bounds per part,
  run `plan_output_pages()` over all pages (spreads need the global median), check plan limits,
  store parts under `tmp/pdf-runs/<runId>/`, create `pdf_runs`, enqueue one `pdf.chunk` per
  part. `pdf.process` stays as an alias so already-queued jobs still work.
- **`pdf.chunk`** (priority 1; 0 if the whole run is ≤ 100 pages): no-op if superseded;
  convert its part with the existing `process_page`/`run_page_pool`; per-page upserts as today
  (fixed keys, so retries overwrite, no `delete_prefix`); progress `+ n` atomically; last chunk
  to finish (`chunks_done + 1 … RETURNING`) enqueues finalize.
- **`pdf.finalize`** (priority 0): today's end-of-`convert()` logic unchanged (insert
  placement, trim, TOC clamp, mark ready), then delete the temp parts and a superseded
  run's images.

### 1.4 Fair claiming

`claim_next_job()` orders by `priority, run_at` and skips workspaces already running
`JOB_MAX_PER_WORKSPACE` jobs (default 2). `enqueue_job` takes `{ workspaceId, priority }`.
Feed syncs, `hotspots.detect`, `catalog.build`, inspect and finalize are priority 0.

### 1.5 Local checks

- `tests/conversion.test.ts`: multi-chunk result identical to single-job result (pages,
  spreads, text, hotspots); insert mode; shorter replacement PDF; superseded run.
- `tests/queue.test.ts` (new): priority, per-workspace cap, heartbeat, fencing, finalize
  enqueued exactly once even when chunks finish together.
- `npm run load:uploads -- --users 10 --small 5` with `WORKER_CONCURRENCY=3`: every user's
  first pages appear within minutes, small uploads finish in ~1–2 min, worker memory stays
  flat. With `WORKER_CRASH_AFTER_PAGES` only one chunk repeats.

**Done (2026-12-18), with one change of design: no splitting.** A test showed that mupdf's
`graftPage` drops every annotation. Parts would lose their links and hotspot comments, and visible
comments would vanish from the page images. Instead mupdf opens the PDF through a file-backed
`Stream` (`open_pdf_file`) that reads only what each page needs. Every chunk opens the whole
PDF this way and converts its range, so links and rendering stay exactly as before, and no part
files are written or cleaned up. With remote storage, a worker streams the source to a temp
cache once (`local_copy`), shared by all chunks it runs; `pdf.finalize` removes it.

- Jobs: `pdf.process` stays the first step (inspect and plan, so existing callers are unchanged), then `pdf.chunk` and `pdf.finalize` (`worker/jobs/pdf/`). A PDF that fits in one chunk (`PDF_CHUNK_PAGES`, default 50 source pages) is converted by `pdf.process` itself.
- `pdf_runs` (migration 0006) holds the page plan, kept-hotspot pages and `done_chunks`, so a retried chunk is counted once and finalize is queued exactly once. `publications.current_pdf_run_id` lets a newer upload supersede a run; its chunks then do nothing.
- Fair claiming: `priority, run_at` ordering, at most `JOB_MAX_PER_WORKSPACE` (2) running per workspace, and default priority by job type (`server/services/jobs.ts`).
- Tests: `tests/chunked_conversion.test.ts` (chunks equal one piece, insert, shorter replacement, superseded) and fair claiming in `tests/queue.test.ts`.

**Results (`dev:local`, 3 job loops):**

| | Baseline (Phase L) | Phase 1 |
|---|---|---|
| 1,000-page PDF alone | 542 s, peak 3.6 GB | — |
| 2 × 1,000 pages at once | — | 475 s and 662 s (≈ 3.3 pages/s together), peak 3.2 GB |
| Small upload during that | 6.6 s | 3.9 s |
| Crash at page 120 of 1,100 | restarts from page 1 after 15 min | the 2 chunks in progress are requeued at start-up; the done chunks stay |

Memory now follows the running chunks (about 12 conversion threads here), not the file size. The
dev server alone holds about 1 GB after compiling pages.

---

## Phase 2 — Large uploads (≈ 3–4 days)

| # | Change | Files |
|---|---|---|
| 2.1 | **Multipart upload API**, same for local and R2: `POST /uploads/multipart` (create, part size), `POST /uploads/multipart/:key/parts` (URLs for part numbers), `POST …/complete`, `DELETE …` (abort). On R2 the URLs are signed S3 part URLs; **locally they point at `PUT /api/v1/uploads/:key/parts/:n`**, which writes part files and joins them on complete. One client code path. | `server/uploads/handler.ts`, `server/services/storage.ts`, `server/services/s3.ts`, `server/routes.ts`, `types/api.ts` |
| 2.2 | **Client uploader**: 16–64 MB parts, 3–4 in parallel, per-part retry, resume after reload (completed parts remembered in localStorage). Small custom code, no new dependency. | upload component in `components/` |
| 2.3 | **Per-plan PDF size** (`maxPdfMb`): Free 100, Standard 500, Commerce 1,000, Agency 2,000 MB. | `types/plans.ts`, `types/enums.ts`, `server/uploads/handler.ts` |

Local check: upload the 1 GB test PDF in the browser, stop the dev server half-way, restart,
and the upload continues from the last part. `load:uploads` uses the multipart path.

**Done (2026-12-18), local storage:**
- `POST /uploads/multipart`, `GET /uploads/:key/parts` (resume), `PUT /uploads/:key/parts/:n`, `POST /uploads/:key/complete`, `DELETE /uploads/:key` (`server/services/multipart.ts`). Parts are files under `uploads/<key>.parts/`. A part must arrive at exactly its size, so a part cut off by a restart is sent again. Complete joins the parts into the usual `uploads/<key>.bin`. The worker's minute schedule removes uploads nobody touched for a day.
- With remote storage the API answers `501 multipart_unavailable` and the browser falls back to the signed single PUT. Signed S3 part URLs stay for the cloud setup.
- Browser (`common/upload.ts`): files from 32 MB go up in 16 MB parts, 4 at a time. A part is retried for about 90 s. The upload key is remembered per file (name, size, date), so choosing the same file again resumes it. `load:uploads` uses the same path.
- 2.3 changed: the local product has no plans, so instead of a size per plan there is one PDF limit, 2 GB (`max_upload_bytes`).

---

## Phase 3 — Go live (after local sign-off)

Everything here is config or code that is off unless its env var is set.

| # | Change | Files |
|

**Local product (2026-12-18), instead of going live for now:** `npm run start:local` builds the app and runs
`next start`, with the worker inside, local database and files, no email service, no plan limits
and no email codes at checkout (`scripts/local_env.mjs`). Items G.1–G.7 are for the cloud setup.
They are not needed locally and stay open. G.3's schedule lock is not needed either, because one
process runs everything.

---|---|---|
| G.1 | `vercel.json` with `"regions": ["bom1"]`. | `vercel.json` (new) |
| G.2 | Add `qpdf` to the worker image; set `WORKER_CONCURRENCY`, `JOB_MAX_PER_WORKSPACE`. | `Dockerfile.worker` |
| G.3 | **Container pool**: wake `worker-0…worker-(N-1)` instead of one `"main"`; the website's wake-up sends queue depth; `/tick` only wakes `worker-0`. Schedules guarded by `pg_try_advisory_lock` so they run once. (The wake-count function is a pure function, unit-tested locally.) | `worker/cloudflare/src/index.ts`, `server/services/jobs.ts`, `worker/runner.ts` |
| G.4 | `wrangler.jsonc`: `standard-4`, `max_instances: 10`, `PDF_WORKERS: 4`. | `worker/cloudflare/wrangler.jsonc` |
| G.5 | Supabase pooler sizing for N containers × small pools. | `server/db/client.ts`, `docs/deploy.md` |
| G.6 | R2 lifecycle rules: abort incomplete multipart after 1 day; delete `tmp/pdf-runs/` after 3 days. Bucket CORS must expose `ETag` for multipart. | `docs/deploy.md` |
| G.7 | Staging run of `load:uploads` against the deployed app before switching users over. | — |

---

## Later (not in this round)

Progressive image sizes (thumb + md first), static reader files in R2 at publish time,
analytics via a queue with rollups and retention.

---

## Expected result

| | Today | Local / one container after Phases 0–2 | Live pool of 10 |
|---|---|---|---|
| Largest PDF | 300 MB / plan pages | 2 GB / 2,000+ pages | same |
| Memory per chunk job | whole PDF × threads (~6 GB for 1 GB) | ~50 MB part × threads | same |
| Small upload during a backlog | waits hours | ~1–2 min | < 1 min |
| 10 × 1,000-page uploads, all done | ~3–5 h | ~3 h, everyone started within minutes | ~15–20 min |
| Crash late in a job | restart from page 1 | one 50-page chunk repeats | same |
| Scheduled publish during a backlog | hours late | on time | on time |

---

## Open decisions

1. **Branch**: `demo` has ~70 uncommitted files. Commit them first, or start from `main`?
2. **Order**: L → 0 → 1 → 2, reviewing after each phase? (recommended)
3. **Plan PDF size limits**: Free 100, Standard 500, Commerce 1,000, Agency 2,000 MB OK?
