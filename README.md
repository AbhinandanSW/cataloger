# Catorella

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
| `npm run dev:next` | Next.js only |
| `npm run worker` | The worker as its own process |
| `npm run worker:http` | The worker as an HTTP service that runs when woken |
| `npm run demo` | Production build with a sample catalog |
| `npm run db:generate` / `db:migrate` / `db:seed` | Create a migration, apply migrations, add demo data |
| `npm run typecheck` / `lint` / `test` | Checks |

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
scripts/      demo, demo data, brand icon generation.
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
