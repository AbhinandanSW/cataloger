# Flipbook Studio

Upload PDF catalogs, add shoppable hotspots, publish as interactive flipbooks.
Runs fully local: SQLite file database, local file storage, background worker — no Docker or Redis.

Architecture & build plan: [`docs/flipbook-platform-plan.html`](docs/flipbook-platform-plan.html)

## Run

Requires **Node 24+** (uses the built-in `node:sqlite`).

```bash
npm install
npm run db:seed      # optional: demo account + "Northwind Home" workspace (see db/seed.ts)
npm run dev          # applies DB migrations, then starts Next.js (:3000) + the worker
```

Open <http://localhost:3000> → sign in with the demo account from `db/seed.ts`, or create your own.

Health check: <http://localhost:3000/api/v1/health>

| Script | What it does |
|---|---|
| `npm run dev` | Migrate DB, run `next dev` and the worker together |
| `npm run dev:next` / `npm run worker` | Run only one of them |
| `npm run db:generate` | After editing `db/schema.ts`, create a new SQL migration |
| `npm run db:migrate` | Apply migrations to `data/app.db` |
| `npm run db:seed` | Create the demo user, workspace and folders (skips if present) |
| `npm run typecheck` / `npm run lint` / `npm test` | Checks |

## What works today

1. **Upload** a PDF from the publication list (↑ Upload PDF). It is stored under `storage/` and a `pdf.process` job is queued.
2. The **worker** renders every page to WebP in 4 sizes, splits double-page spreads, extracts text for search and turns PDF links into draft hotspots. The list shows live progress.
3. **Edit** (`/w/<ws>/p/<id>/edit`): pick a tool, drag on a page, fill in the right panel. Autosaves per page; undo/redo; keyboard shortcuts.
4. **Publish** → Live or Unlisted. Readers get a frozen snapshot; later edits show "Unpublished changes" until published again.
5. **View** at `/v/<ws>/<slug>` (1/2-page view, thumbnails, search, saved products, share). Members can add `?preview=1` to see the draft.
6. **Embed** on a website: `<iframe src="http://localhost:3000/v/<ws>/<slug>/embed" width="100%" height="640" allowfullscreen></iframe>`.
   Custom-action hotspots post `{ type: "flipbook:action", key, config }` to the parent page.

Product hotspots show placeholders until product feeds are built (next step). Image and slideshow hotspots need the media library.

## Folder structure

```
app/          Next.js pages — one folder per page: page.tsx + page.module.css
  api/v1/[...path]/route.ts   single entry that hands every API call to server/
server/       Backend (not named api/: Vercel would deploy each file there as its own function)
  routes.ts   every endpoint: method, path, auth, handler
  <area>/handler.ts           handlers for that area (publications, feeds, …)
  _lib/       router, auth/session, http helpers
components/   Small shared UI components (Component.tsx + Component.module.css)
hooks/        React hooks (data fetching with React Query, editor state)
types/        Shared types + Zod schemas (overlay JSON, API bodies, enums, DB row types)
utils/        Shared helpers; utils/server/ is Node-only (storage, passwords, jobs)
db/           Drizzle schema, Postgres client (Supabase, or embedded PGlite locally), migrations
workers/      Background worker: job queue in Postgres, PDF conversion, feed sync, cron
data/         Embedded local database (git-ignored)
storage/      Uploaded PDFs and rendered page images (git-ignored)
```

## Conventions

- API handlers throw `HttpError` helpers (`notFound()`, `forbidden()`…) and validate bodies with `parseBody(req, schema)` using schemas from `types/api.ts`.
- Hotspot positions are fractions of the page (0–1). Schemas live in `types/overlay.ts`.
- Atomic multi-row writes use `db.batch([...])` (see note in `db/client.ts`).
- Next.js 16 with Cache Components: pages read `params` / `useParams()` inside a `<Suspense>` boundary, and layouts keep `{children}` outside it.
- Auth: email + password (scrypt), httpOnly `fb_session` cookie, sessions in SQLite. `proxy.ts` redirects signed-out visitors away from `/w/*`; the API is the real check. State-changing API calls from another origin are rejected.
- Roles: owner > admin (members, settings) > editor (folders, publications) > viewer (read-only). Non-members get 404.
- Tests live in `tests/`; each test file runs against its own temporary SQLite database.
