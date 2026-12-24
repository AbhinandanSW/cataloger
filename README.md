# WizCatalog

Upload PDF catalogs, add shoppable hotspots, publish them as interactive flipbooks.

How the worker, storage and data model fit together: open
[`docs/how-it-works.html`](docs/how-it-works.html) in a browser.

## Run it

Needs Node 24. Run `npm run dev`. No `.env` is needed. Without `DATABASE_URL` the app uses an
embedded Postgres (PGlite) and stores files on disk. All of that data lives under `local/`,
which git ignores.

| Command | What it does |
|---|---|
| `npm run dev` | Migrates the database, then starts Next.js on :3000 and the worker |
| `npm run start:local` | **The local product**: production build and `next start`, everything on this computer (see below) |
| `npm run dev:local` | The same local setup with `next dev` |
| `npm run dev:next` | Next.js only |
| `npm run worker` | The worker as its own process |
| `npm run worker:http` | The worker as an HTTP service that runs when woken |
| `npm run demo` | Production build with a sample catalog |
| `npm run db:generate` / `db:migrate` / `db:seed` | Create a migration, apply migrations, add demo data |
| `npm run typecheck` / `lint` / `test` | Checks |
| `npm run make:pdf -- --pages 1000 --mb 200 --spreads` | Writes a big test PDF to `local/test_pdfs/` |
| `npm run load:uploads -- --users 3 --small 2 --pdf <file>` | Upload load test against the running app (times per upload, peak memory) |
| `npm run jobs` (`-- --watch`) | The job queue and the app's memory |

### The local product

`npm run start:local` (or `dev:local` while developing) runs everything on this computer,
whatever `.env` says. The settings live in `scripts/local_env.mjs`.

- Database: embedded Postgres in `local/db`. Files: `local/storage`. No Supabase, R2 or S3.
- Worker: inside the app, 3 jobs at once. PDFs are converted in chunks of 50 pages. A workspace runs at most 2 jobs at a time.
- Uploads: PDFs up to 2 GB. Files of 32 MB or more go up in 16 MB parts, 4 at a time. A failed part is retried for about 90 s, so a server restart doesn't lose the upload. Choosing the same file again after a reload resumes it.
- No email service: every email is printed in the console and saved to `local/storage/outbox/`. Buyers place orders without an email code (`NEXT_PUBLIC_CHECKOUT_EMAIL_CODES=off`).
- No pricing: plan limits are off (`PLAN_LIMITS=off`). Every workspace has every feature, and the Plan tab is hidden.
- Sign in: `demo@flipbook.local` with the password that the start banner prints (a platform admin). It is random per install and saved in `local/demo-password.txt`. The app listens on 127.0.0.1 only.

Hosting: [`docs/deploy.md`](docs/deploy.md).

## Where things are

```
app/          Next.js routes. Each page.tsx renders one screen.
screens/      One folder per page screen (index.tsx plus its parts).
components/   Shared components built from ui/, used by several screens.
ui/           The component library: small Tailwind components, no data fetching.
common/       Plain functions shared by browser and server (format, slug, geometry, roles).
hooks/        Small browser hooks. hooks/queries/ holds the React Query data hooks.
stores/       Zustand stores (the editor state).
types/        Shared types and zod schemas.
server/       The API: api/internal, api/external, auth, http, services, db.
worker/       Background job runner: PDF conversion, feed sync, hotspots, scheduled publishing.
scripts/      dev:local, demo, demo data, test PDFs, load test, jobs view, brand icons.
assets/       Source assets (brand SVGs) used to build public/.
docs/         Notes and deploy guide.
local/        Local database and files. Not in the repo.
tests/        Vitest tests.
```

See [`docs/code-structure.md`](docs/code-structure.md) for the conventions.

## APIs

- Internal API: `/api/internal`. Used by the app itself. Needs the session cookie.
- External API: `/api/v1`. Used by client platforms. Send `Authorization: Bearer fbk_...` with
  an API key. The OpenAPI spec is at `/api/v1/openapi.json`. The public reference is at `/docs/api`.

Both are served through one catch-all route each in `app/api/`, which hands the request to
`server/api`.

Slow work (PDF conversion, feed syncs, auto hotspots) is queued in the `jobs` table. The
worker picks it up.

Next.js 16 has breaking changes. Read `AGENTS.md` before writing Next.js code.
