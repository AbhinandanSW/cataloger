# Catorella

**Catalogs. Reimagined.** Upload PDF catalogs, add shoppable hotspots, publish them as interactive flipbooks.

**How it all works** (worker, storage, data model, request flow): open
[`docs/how-it-works.html`](docs/how-it-works.html) in a browser.

## Run it

Needs **Node 24**. Nothing else to install: without `DATABASE_URL` the app uses an embedded
Postgres (PGlite) in `data/` and stores files in `storage/`.

| Command | What it does |
|---|---|
| `npm run dev` | Development server on :3000 (the worker runs inside it) |
| `npm run demo` | Fast local demo: production build, sample catalog with products, every feature on. Sign in as `demo@flipbook.local` / `demo-password-123` |
| `npm run db:seed` | Demo user and "Northwind Home" workspace |
| `npm run worker` | The worker as its own process (only with a shared `DATABASE_URL`) |
| `npm run worker:http` | The worker as a small HTTP service that runs when woken (Render, containers) |
| `npm run db:generate` / `db:migrate` | After editing `db/schema.ts`: create / apply a migration |
| `npm run typecheck` / `lint` / `test` | Checks |

Hosting (Vercel + Supabase + Render): [`docs/deploy.md`](docs/deploy.md).

## Where things are

```
app/                    Pages (Next.js App Router). One folder per URL: page.tsx + page.module.css
  w/[workspace]/…         The studio: publications, editor, products, media, settings
    p/[id]/edit/            Hotspot editor; its parts are in _components/
  v/[workspace]/[slug]/   The public reader (and /embed for iframes)
  api/v1/[...path]/       One route that hands every API call to server/

server/                 The backend (all API logic)
  routes.ts               Every endpoint: method, path, who may call it, handler
  <area>/handler.ts       Handlers per area: publications, pages, feeds, viewer, auth …
  _lib/                   Request plumbing shared by handlers: router, auth, http errors, plans
  services/               Node-only building blocks: file storage, job queue, feed parsing,
                          passwords, mail, SEO. Used by handlers AND the worker

workers/                Background worker (jobs in the Postgres "jobs" table)
  runner.ts               Poll loop + every-minute schedules
  server.ts               Same work as an HTTP service that sleeps between wake-ups
  queue.ts                Claim / complete / retry jobs (FOR UPDATE SKIP LOCKED)
  handlers.ts             Job type -> function
  pdf.ts, pdfPage*.ts     pdf.process: PDF -> page images, text, auto hotspots
  feedSync.ts             feed.sync: product feed -> products table
  autoHotspots.ts, hotspotDetect.ts   hotspots.detect and the detection itself
  schedules.ts            Scheduled publish / unpublish

db/                     Drizzle schema (all tables), database client, migrations, seed
components/             Reusable UI. Each: Name/Name.tsx + Name.module.css
  FlipbookViewer/         The reader: Reader, PageView, panels/, overlays/, hooks/
hooks/                  React hooks: API data (React Query) and editor state (zustand)
types/                  Shared types and Zod schemas: API bodies, hotspots, settings, plans
utils/                  Small helpers safe in the browser and on the server
scripts/                demo.mjs (npm run demo), demo-data.ts (sample catalog),
                        brand-icons.mjs (logo -> favicons, app icons, link preview)
tests/                  Vitest; each file gets its own in-memory database
```

**Rule of thumb:** browser code lives in `app/`, `components/`, `hooks/`; server code lives
in `server/`, `workers/`, `db/`; `types/` and `utils/` are shared by both.

## How a request flows

```
page / component ──hook (React Query)──> apiFetch("/…") ──> app/api/v1/[...path]/route.ts
   ──> server/routes.ts ──> server/<area>/handler.ts ──> db (Drizzle) / services/storage
```

Slow work (PDF conversion, feed syncs, auto hotspots) is not done in the request: the
handler adds a row to the `jobs` table and the worker picks it up.

## Conventions

- Handlers validate input with `parseBody(req, schema)` (schemas in `types/api.ts`) and fail
  with `notFound()`, `forbidden()` … from `server/_lib/http.ts`.
- Hotspot positions are fractions of the page (0–1); hotspot schemas are in `types/overlay.ts`.
- Readers see a frozen **snapshot** made on Publish; editing never changes the live flipbook.
- Writes that must happen together use `db.transaction(...)` or `atomic([...])` (`db/client.ts`).
- Roles: owner > admin > editor > viewer. Non-members get 404, not 403.
- Next.js 16 with Cache Components: read `params` inside `<Suspense>`; see `AGENTS.md`.
