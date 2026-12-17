# Scale upgrade plan (local first)

Status: **draft for review**. Nothing here is implemented yet.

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
| Database | PGlite in `data/local-db` when `DATABASE_URL` is unset; the worker then runs inside `next dev` (`instrumentation.ts`) | Your `.env` sets `DATABASE_URL`, `SUPABASE_*` and `WORKER_WAKE_URL`, so `npm run dev` actually talks to Supabase and the Cloudflare worker. There is no one-command fully local mode. |
| Storage | `./storage` folder when no S3/Supabase env | No multipart upload path. |
| Worker | One job loop, one job at a time | No way to see parallel/fair behaviour locally. |
| Test data | Small fixtures in `tests/fixtures` | No 1,000-page / 1 GB PDF, no way to fire 10 uploads at once. |
| Tools | `node` only (no Docker, no qpdf on this machine) | Anything needing a native binary must be optional. |

---

## Phase L — Local toolkit (≈ 1 day, first)

Makes every later phase quick to try.

| # | Change | Files |
|---|---|---|
| L.1 | **`npm run dev:local`**: starts `next dev` with `DATABASE_URL`, `S3_*`, `SUPABASE_*`, `WORKER_WAKE_URL` blanked (Next does not override env vars that are already set), so it always uses PGlite + `./storage` + the in-process worker, whatever is in `.env`. Separate data folders (`data/local-db`, `storage/`) so it never touches Supabase data. | `scripts/dev-local.mjs` (new), `package.json` |
| L.2 | **`WORKER_CONCURRENCY`** (default 1 now, 3 locally): the worker runs N job loops at once in one process. With PGlite this is how we "simulate a pool of containers" locally; in production it is also how one bigger container uses its CPUs. | `workers/runner.ts`, `workers/server.ts` |
| L.3 | **Big test PDFs**: `npm run make:pdf -- --pages 1000 --mb 1000 --spreads` writes a PDF with photo-like pages (random noise images, text, some landscape spreads, link annotations) to `data/test-pdfs/`. Generated with mupdf, so no download needed. | `scripts/make-big-pdf.ts` (new) |
| L.4 | **Load test**: `npm run load:uploads -- --users 10 --pdf data/test-pdfs/1000p.pdf` signs in as seeded users in different workspaces, uploads at the same time through the real API, and prints per-upload: upload time, time to first page, time to done, retries, and the worker's peak memory. Also `--small 5` to add small uploads and check they aren't blocked. | `scripts/load-uploads.ts` (new), `db/seed.ts` (extra workspaces) |
| L.5 | **`npm run jobs`**: prints the queue (by status, priority, workspace, running time, attempts) and the `pdf_runs` progress. `--watch` refreshes every second. | `scripts/jobs-status.ts` (new) |
| L.6 | **Crash test switch**: `WORKER_CRASH_AFTER_PAGES=300` (dev only) kills the worker mid-job so retry/heartbeat behaviour can be seen locally. | `workers/pdf.ts` |

Local check: `npm run dev:local`, `npm run make:pdf`, `npm run load:uploads -- --users 1` reproduces today's numbers. These become the baseline.

---

## Phase 0 — Correctness fixes (≈ 1 day)

| # | Change | Files | Local check |
|---|---|---|---|
| 0.1 | **Schedules not blocked by a backlog.** Schedules run on their own timer, never inside the drain loop; fixes `/tick` during `/run` dropping schedules. | `workers/server.ts`, `workers/runner.ts` | Schedule a publish 1 min ahead while `load:uploads` runs; it goes live on time. |
| 0.2 | **Heartbeat + fencing.** Renew `locked_at` every 30 s; stale after 2 min (was 15). `completeJob`/`failJob` only apply if the row is still `running` with the same `attempts`. | `workers/queue.ts`, `workers/runner.ts` | Unit tests + `WORKER_CRASH_AFTER_PAGES`. |
| 0.3 | **Reader cache headers.** Published public responses get `s-maxage` + `stale-while-revalidate`; versioned page chunks `immutable`; drafts/members/password stay `private, no-store`. (Read the Next 16 caching docs first.) | `server/viewer/handler.ts` | Test asserts headers. |
| 0.4 | **One catalog load per page view**: React `cache()` around `loadPublicCatalog`. | `server/services/seo.ts` | Query count log in dev. |
| 0.5 | **Shared rate limits** in a Postgres table (works on PGlite too), applied to password unlock, sign-in and analytics beacons. | `server/_lib/rateLimit.ts`, migration | Tests. |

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
  run `planOutputPages()` over all pages (spreads need the global median), check plan limits,
  store parts under `tmp/pdf-runs/<runId>/`, create `pdf_runs`, enqueue one `pdf.chunk` per
  part. `pdf.process` stays as an alias so already-queued jobs still work.
- **`pdf.chunk`** (priority 1; 0 if the whole run is ≤ 100 pages): no-op if superseded;
  convert its part with the existing `processPage`/`runPagePool`; per-page upserts as today
  (fixed keys, so retries overwrite, no `deletePrefix`); progress `+ n` atomically; last chunk
  to finish (`chunks_done + 1 … RETURNING`) enqueues finalize.
- **`pdf.finalize`** (priority 0): today's end-of-`convert()` logic unchanged (insert
  placement, trim, TOC clamp, mark ready), then delete the temp parts and a superseded
  run's images.

### 1.4 Fair claiming

`claimNextJob()` orders by `priority, run_at` and skips workspaces already running
`JOB_MAX_PER_WORKSPACE` jobs (default 2). `enqueueJob` takes `{ workspaceId, priority }`.
Feed syncs, `hotspots.detect`, `catalog.build`, inspect and finalize are priority 0.

### 1.5 Local checks

- `tests/conversion.test.ts`: multi-chunk result identical to single-job result (pages,
  spreads, text, hotspots); insert mode; shorter replacement PDF; superseded run.
- `tests/queue.test.ts` (new): priority, per-workspace cap, heartbeat, fencing, finalize
  enqueued exactly once even when chunks finish together.
- `npm run load:uploads -- --users 10 --small 5` with `WORKER_CONCURRENCY=3`: every user's
  first pages appear within minutes, small uploads finish in ~1–2 min, worker memory stays
  flat. With `WORKER_CRASH_AFTER_PAGES` only one chunk repeats.

---

## Phase 2 — Large uploads (≈ 3–4 days)

| # | Change | Files |
|---|---|---|
| 2.1 | **Multipart upload API**, same for local and R2: `POST /uploads/multipart` (create, part size), `POST /uploads/multipart/:key/parts` (URLs for part numbers), `POST …/complete`, `DELETE …` (abort). On R2 the URLs are signed S3 part URLs; **locally they point at `PUT /api/v1/uploads/:key/parts/:n`**, which writes part files and joins them on complete. One client code path. | `server/uploads/handler.ts`, `server/services/storage.ts`, `server/services/s3.ts`, `server/routes.ts`, `types/api.ts` |
| 2.2 | **Client uploader**: 16–64 MB parts, 3–4 in parallel, per-part retry, resume after reload (completed parts remembered in localStorage). Small custom code, no new dependency. | upload component in `components/` |
| 2.3 | **Per-plan PDF size** (`maxPdfMb`): Free 100, Standard 500, Commerce 1,000, Agency 2,000 MB. | `types/plans.ts`, `types/enums.ts`, `server/uploads/handler.ts` |

Local check: upload the 1 GB test PDF in the browser, stop the dev server half-way, restart,
and the upload continues from the last part. `load:uploads` uses the multipart path.

---

## Phase 3 — Go live (after local sign-off)

Everything here is config or code that is off unless its env var is set.

| # | Change | Files |
|---|---|---|
| G.1 | `vercel.json` with `"regions": ["bom1"]`. | `vercel.json` (new) |
| G.2 | Add `qpdf` to the worker image; set `WORKER_CONCURRENCY`, `JOB_MAX_PER_WORKSPACE`. | `Dockerfile.worker` |
| G.3 | **Container pool**: wake `worker-0…worker-(N-1)` instead of one `"main"`; the website's wake-up sends queue depth; `/tick` only wakes `worker-0`. Schedules guarded by `pg_try_advisory_lock` so they run once. (The wake-count function is a pure function, unit-tested locally.) | `cloudflare/src/index.ts`, `server/services/jobs.ts`, `workers/runner.ts` |
| G.4 | `wrangler.jsonc`: `standard-4`, `max_instances: 10`, `PDF_WORKERS: 4`. | `cloudflare/wrangler.jsonc` |
| G.5 | Supabase pooler sizing for N containers × small pools. | `db/client.ts`, `docs/deploy.md` |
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
