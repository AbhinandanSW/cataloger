# WizCatalog

Upload PDF catalogs, add shoppable hotspots, publish them as interactive flipbooks.

Everything runs on one computer: one Node process serves the site and does the background
work, the database is one SQLite file, and files are in a folder. No other service is needed.

## Run it

Needs Node 24.

```
npm install
npm start
```

This builds the app, starts it on http://localhost:3000 and prints the sign-in of the demo account.
No `.env` is needed; `.env.example` lists what can be changed.

| Command | What it does |
|---|---|
| `npm start` | Production build and server. `-- --port 4000` changes the port, `-- --lan` opens it to your own network |
| `npm run dev` | The same with live reload, for development |
| `npm run demo` | A separate copy with a sample catalog, in `local/demo` |
| `npm run db:generate` / `db:migrate` / `db:seed` | Create a migration, apply migrations, add the demo account |
| `npm run typecheck` / `lint` / `test` | Checks |
| `npm run make:pdf -- --pages 1000 --mb 200 --spreads` | Writes a big test PDF to `local/test_pdfs/` |
| `npm run load:uploads -- --users 3 --small 2 --pdf <file>` | Upload load test against the running app |
| `npm run jobs` (`-- --watch`) | The job queue and the app's memory |

- **Database**: `local/app.db` (SQLite). If it is empty and `local/db` holds data of an earlier
  version (PGlite), the first start copies that data over and leaves the old folder as it is.
- **Files**: `local/storage`, or any S3-compatible bucket (`S3_*` in `.env`).
- **Backups**: a copy of the database every day in `local/backups`, the last 7. Files are not
  copied: back up `local/storage` yourself.
- **Worker**: inside the app. PDF conversion, feed syncs, auto hotspots, scheduled publishing.
- **Email**: printed in the console and saved to `local/storage/outbox/` unless `SMTP_HOST` is set.

Open it to other people: [`docs/deploy.md`](docs/deploy.md).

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
server/       The API: api/internal, auth, http, services, db.
worker/       Background jobs, the schedule and the daily backup.
scripts/      dev, start, demo, demo data, test PDFs, load test, jobs view, brand icons.
assets/       Source assets (brand SVGs) used to build public/.
docs/         Notes and the hosting guide.
local/        Local database and files. Not in the repo.
tests/        Vitest tests.
```

See [`docs/code-structure.md`](docs/code-structure.md) for the conventions and
[`THREAT-MODEL.md`](THREAT-MODEL.md) for the security rules.

The API is `/api/internal`, used by the app itself with the session cookie. One catch-all
route in `app/api/` hands every request to `server/api`. Slow work is queued in the `jobs`
table and picked up by the worker.

`docs/how-it-works.html`, `docs/architecture.html`, the decks and `docs/scale-upgrade-plan.md`
describe the earlier cloud design (Postgres, separate worker) and are kept for reference.

Next.js 16 has breaking changes. Read `AGENTS.md` before writing Next.js code.
