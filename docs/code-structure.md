# Code structure

Where each kind of code lives, and the conventions all files follow.

## Folders

```
app/                              Next.js routes only. Each page.tsx is a few lines that
                                  render one screen from screens/. No styles, no logic.
  login/page.tsx
  w/[workspace]/(shell)/...
  api/v1/[...path]/route.ts         → server/api (external API, API key; internal API, session cookie)
  docs/api/page.tsx                 Public API reference at /docs/api

ui/                               Component library. Small, styled with Tailwind, no data fetching.
  One file per component (button.tsx, chip.tsx, table.tsx, ...) and an index.ts barrel.

components/                       Shared components built from ui/. Used by several screens.
  Single files (modal.tsx, page_header.tsx, ...) or a folder for larger ones
  (media_library/, flipbook_viewer/, publication_list/).

screens/                          One folder per page. index.tsx is the page; extra pieces sit
                                  in the same folder, built from components/ and ui/.
  publications/index.tsx  publication_settings/  editor/  viewer/  ...

hooks/                            Small browser hooks: use_debounced_value.ts, use_windowing.ts ...
  queries/                        React Query hooks with their query keys: use_publications.ts ...
stores/                           Zustand stores: use_editor_store.ts.
common/                           Plain functions used in browser and server:
                                  format.ts  slug.ts  geometry.ts  roles.ts  api_client.ts ...
types/                            Shared types and zod schemas.

server/
  api/
    internal/                     Used by our own app (session cookie).
      routes.ts                   The route table.
      publications/list.ts  get.ts  create.ts  update.ts ...
      auth/log_in.ts  sign_up.ts ...
    external/                     Used by clients' platforms (API key).
      routes.ts
      openapi.ts                  OpenAPI spec built from the zod schemas.
      publications/list.ts  get.ts  …
  auth/                           session.ts  api_key.ts  guards.ts
  http/                           router.ts  responses.ts  errors.ts  rate_limit.ts
  services/                       storage/  mail/  jobs/  plans/  catalog/  …
  db/                             client.ts  schema.ts  migrations/  seed.ts

worker/                           Background worker, own folder.
  index.ts  runner.ts  queue.ts  server.ts  schedules.ts
  jobs/pdf/  jobs/feed_sync.ts  jobs/hotspots/  jobs/catalog_build.ts
  cloudflare/                     The Cloudflare container wrapper.

assets/                           Source assets (brand SVGs) used to build public/
                                  (node scripts/brand-icons.mjs).
public/                           Files served as-is (icons, manifest images). Next needs this name.

local/                            Git-ignored. Everything the app writes when running locally:
  db/          embedded Postgres (PGlite)
  storage/     uploaded PDFs, page images, media
  test_pdfs/   generated test PDFs

scripts/  tests/  docs/
```

## Conventions

- **File and folder names**: snake_case (`publication_list/index.tsx`, `date_format.ts`).
  Exports follow the usual rules: components and types are PascalCase, hooks are
  `useCamelCase` (React's lint rule needs it), other functions and variables are camelCase,
  constants are UPPER_SNAKE. Hook files are named after the hook (`useDebouncedValue.ts`).
  Database columns stay snake_case.
- **Styling**: Tailwind. Styles live almost entirely in `ui/`; `components/` and `screens/`
  mostly arrange `ui/` pieces and only pass layout props or a few utility classes. No CSS modules.
- **Data**: all server data through React Query hooks in `hooks/queries/`; local UI state in
  the component or a Zustand store in `stores/`. No fetching inside `ui/`.
- **API handlers**: one request per file. Each file: a short comment saying the method, path,
  who can call it and what it returns; then parse input (zod), check access, do the work,
  return the response.
- **No dead code**: every file is imported somewhere or is an entry point; unused exports,
  files and folders are removed.
- **Comments** explain why, not what. Short and plain.
