# Threat model: WizCatalog
<!-- threat-model-format: 1 -->

> Draft written from the code by an agent. It is not the owners' statement until an owner has read and corrected it.

## System
WizCatalog is a multi-tenant Next.js 16 web app: a studio where workspace members upload PDF catalogs, add hotspots,
import product feeds and publish interactive flipbooks; a public reader (`/v/...`, `/c/...`, embeds on customer sites)
with search, cart and orders; one internal API (`/api/internal`, session cookie) and background jobs for PDF
conversion, feed syncs, hotspots and scheduled publishing.
It is one Node process on one computer (`npm start`, settings in `scripts/local_env.mjs`): SQLite in `local/app.db`,
files in `local/storage` or a private S3-compatible bucket, the worker inside the server (`instrumentation.ts`), emails
printed and saved to `local/storage/outbox/` unless SMTP is set. By default it listens on 127.0.0.1. It can be put on the
internet behind a proxy of the owner's (`docs/deploy.md`: `APP_URL`, `TRUST_PROXY`).
There are no API keys, invitations, plans or platform admins.
Does not ship: `tests/`, `docs/`, `.bench/`, `assets/`, and `scripts/` except `start_local.mjs`, `dev_local.mjs`,
`demo.mjs` and `local_env.mjs`.

## Principals
- P1 Anonymous visitor / reader: anyone on the internet. Controls: every request to public routes (reader pages,
  `/api/internal/v/*`, `/api/internal/files/*`, sign-up, login, forgot/reset password),
  cookies, `Origin`, `X-Forwarded-For` and `X-Forwarded-Host` headers, beacon and checkout bodies, publication ids
  and slugs. Trusted for: nothing.
- P2 Remote content host: the servers behind feed URLs, product image URLs, video and external-overlay URLs that
  workspace members enter. Controls: response bodies, headers, redirects, DNS answers. Trusted for: nothing.
- P3 Signed-in user outside the target workspace: anyone can sign up (no email verification found). Controls: any
  session-authenticated request with any workspace slug, resource id, upload key or feed URL. Trusted for: their own
  account and workspaces they create (they become owner).
- P5 Workspace viewer: may view publications and analytics of their workspace (`common/roles.ts` `PERMISSIONS`).
- P6 Workspace editor: may upload, edit pages and hotspots, publish, sync feeds, manage folders and orders.
  Controls: PDF, image, video and feed file contents, overlay JSON, catalog settings.
- P7 Workspace admin: may change and remove members (not the owner), feeds, workspace settings and reader custom code
  (`codeInjection`, runs in readers' browsers). Controls: feed URLs, custom code, settings.
- P8 Workspace owner: everything in the workspace; the owner role cannot be assigned or changed through the API.
- P9 Another website or program: a page the user has open, or a name re-pointed at 127.0.0.1. Controls: requests from
  the user's browser to the app. Trusted for: nothing.
- P11 Operator: sets environment variables, database, buckets and deployment. Trusted for: everything.

## Assets
- A1 Workspace data: draft and archived publications, original PDFs, uploads, media, products, feeds, folders,
  analytics, member lists. A cross-tenant read or write is the main loss.
- A2 Buyer data in orders and checkout codes: name, email, phone, notes, cart contents.
- A3 Credentials and tokens: password hashes, sessions, TOTP secrets, login challenges, reset tokens,
  unlock cookies, checkout tokens, storage and mail credentials, the database file and its backups.
- A4 Content of password-protected publications.
- A5 The computer's network position: services on the same machine and on the owner's network.
- A6 The app origin: script running on it acts as any signed-in studio user who opens a reader page, since studio,
  API and reader share one origin.
- A7 Capacity: job slots, disk space, memory.

## Wanted
- W1 A principal reads or changes another workspace's objects (publications, pages, assets, feeds, products, orders,
  analytics, members) by id or slug. Where: S2, S5, S6, S7. Why: multi-tenant data (A1, A2) (assumed).
- W2 A role does more than its rank allows: viewer writes, editor manages members or settings, admin
  takes the owner role. Where: S2, S1. Why: A1, A7 (assumed).
- W3 Account takeover or authentication bypass: session forgery, two-step bypass, reset-token reuse, login
  brute force past the limits, CSRF on session writes. Where: S1, S2. Why: A3 (assumed).
- W4 An anonymous reader gets draft, archived or password-protected content, or the products or orders of a
  workspace through the reader API. Where: S4, S5, S6. Why: A1, A4 (assumed).
- W5 Server-side request forgery or local file access through feed URLs, image URLs, storage keys or upload keys.
  Where: S6, S7, S8. Why: A5, A3 (assumed).
- W6 Script execution on the app origin from catalog content: overlays, feed fields, custom code leaving its
  sandbox, uploaded files served inline. Where: S4, S6, S9. Why: A6 (assumed).
- W7 Order forgery, price tampering or buyer data exposure. Where: S5. Why: A2 (assumed).
- W8 A crafted PDF, image or feed escapes its job or its workspace.
  Where: S8, S7. Why: A5, A7 (assumed).

## Not wanted
- N1 With `FILES_PUBLIC_URL` set, anyone who has a file's address can open it, also from drafts and protected catalogs.
  Reason: the owner chooses this for speed; without the setting files are access-checked. Source: `.env.example`.
- N2 Without `TRUST_PROXY` all visitors share the per-visitor limits. Reason: a forged header must not lift them.

## Validation
- V1 A finding names the request (method, path, body), the principal that sends it (P1–P11), and the handler path
  from `server/http/router.ts` `create_router` to the operation, with the access check it passes or skips.
- V2 A cross-tenant finding names both workspaces, the id or slug that crosses, and why `check_role` (or the
  publication / order / feed lookup) does not stop it.
- V3 A finding that depends on the setup says which: loopback only (the default), `--lan`, or behind a proxy with
  `APP_URL` and `TRUST_PROXY`; and local files or a bucket.
- V4 To check a finding, `npm test` runs the vitest suite in `tests/` against a temporary SQLite database
  (`tests/setup.ts`, `tests/apiClient.ts`); access tests live in `tests/protection.test.ts`,
  `tests/workspaces.test.ts`, `tests/orders.test.ts`, `tests/rate_limits.test.ts`, `tests/auth.test.ts`, `tests/security.test.ts`.
- V5 A denial of service counts only if one principal at P3 or below causes it within the rate limits (assumed).

## Surfaces
### S1 Authentication and account
- paths: `server/api/internal/auth/**`, `server/api/internal/account/**`, `server/auth/session.ts`, `server/services/auth.ts`, `server/services/password.ts`, `server/services/totp.ts`, `server/services/mail.ts`, `proxy.ts`, `common/session.ts`, `app/login/**`, `app/signup/**`, `app/forgot-password/**`, `app/reset-password/**`, `screens/auth/**`, `screens/account/**`
- reached by: P1, P3
- input: email, password, two-step code and challenge, reset token, session cookie
- invariants:
  - I1 A session is a random token stored only as `hash_token`; the cookie is HttpOnly, SameSite=Lax, Secure when `APP_URL` is https, 30 days. Enforced: `server/auth/session.ts` `create_session`, `session_cookie`, `get_session_user`.
  - I2 Login counts only wrong passwords, at most 10 per email and 50 per address in 15 minutes; a browser that signed in to the account before has its own count, so strangers cannot lock the owner out. It runs a dummy hash for unknown emails. Enforced: `server/api/internal/auth/log_in.ts` `log_in`, `server/services/auth.ts` `check_against_dummy_password`.
  - I3 With two-step on, a right password yields only an expiring, hashed login challenge; the session follows the code, whose failures are limited. Enforced: `log_in.ts` `log_in`, `server/api/internal/auth/log_in_two_step.ts`.
  - I4 A reset token works once before it expires; using it voids every open reset link and every session of the account. Enforced: `server/api/internal/auth/reset_password.ts` `reset_password`.
  - I5 Passwords are hashed with salted scrypt and compared in constant time. Enforced: `server/services/password.ts` `hash_password`, `verify_password`.
  - I6 `proxy.ts` only redirects cookieless visitors of `/w/*`, `/onboarding`, `/account` to `/login`; it is not authorization: the API decides. Enforced: `proxy.ts` `proxy`.
  - I42 Changing the password, setting up two-step and turning it off ask for the password again (turning it off also for a code). Enforced: `server/api/internal/auth/**`.
- sinks: session creation, password change, two-step disable, outgoing email

### S2 Studio workspace API
- paths: `app/api/internal/**`, `server/api/index.ts`, `server/api/internal/routes.ts`, `server/http/**`, `server/api/internal/workspaces/**`, `server/api/internal/members/**`, `server/api/internal/folders/**`, `server/api/internal/publications/**`, `server/api/internal/pages/**`, `server/api/internal/assets/**`, `server/api/internal/products/**`, `server/api/internal/catalogs/**`, `server/api/internal/analytics/**`, `server/api/internal/health/**`, `server/services/*.ts`, `server/services/catalog/**`, `server/db/**`, `common/roles.ts`, `types/**`, `app/w/**`, `app/onboarding/**`, `app/account/**`, `screens/**`, `components/**`, `hooks/**`, `stores/**`, `ui/**`
- reached by: P3, P5, P6, P7, P8, P9
- input: JSON bodies, `:ws` slugs and resource ids in paths, query strings, overlay and settings JSON
- invariants:
  - I7 Every route declares `auth`; a `user` route returns 401 before its handler runs unless the session cookie resolves to a user. Enforced: `server/http/router.ts` `create_router`, `find_user`.
  - I8 A non-GET request is refused when `Sec-Fetch-Site` is not same-origin or `Origin` is another host; with `ALLOWED_HOSTS` (set by the start scripts) the `Host` header must be one of ours. Enforced: `server/http/router.ts` `assert_same_origin`, `assert_allowed_host`.
  - I9 A handler with `:ws` calls `require_workspace_role`; a handler with a resource id loads it with its workspace and checks the caller's role there (`require_publication`, `require_feed`, `find_order`, `require_workspace_role_by_id`). Non-members get 404, low roles 403. Enforced: `server/auth/session.ts` `check_role`, `server/services/publications.ts` `require_publication`.
  - I10 Members are managed by admin and above; the owner role cannot be assigned, and the owner's role cannot be changed. Enforced: `server/api/internal/members/update_role.ts` `update_member_role`, `types/api.ts` `assignable_role`.
- sinks: database writes, publishing, member and role changes, job enqueue

### S4 Public reader
- paths: `server/api/internal/viewer/**`, `server/services/viewer.ts`, `server/services/seo.ts`, `server/auth/viewer_access.ts`, `server/http/cache_headers.ts`, `app/v/**`, `app/c/**`, `app/sitemap.ts`, `app/robots.ts`, `app/manifest.ts`, `screens/viewer/**`, `screens/archive/**`
- reached by: P1, and members P5–P8 for drafts
- input: workspace and publication slugs, `preview=1`, publication ids, search text, unlock password, beacon batches, unlock cookie
- invariants:
  - I17 Non-members see only the published snapshot of a live or unlisted publication; drafts, archived and never-published ones are 404; `preview=1` shows the draft to members only. Enforced: `server/services/viewer.ts` `viewer_source`, `is_public`.
  - I18 A password-protected publication needs the unlock cookie, sha256 of id and password hash, compared in constant time; a new password voids old cookies. Enforced: `server/auth/viewer_access.ts` `is_unlocked`, `unlock_cookie`.
  - I19 Password tries are limited to 10 per IP and publication in 10 minutes. Enforced: `server/auth/viewer_access.ts` `check_unlock_rate`.
  - I20 Catalog search answers only for public, unlocked publications. Enforced: `server/api/internal/viewer/search.ts` `search_catalog`.
  - I21 Server-rendered metadata covers only live or unlisted published catalogs and omits page text and cover of protected ones. Enforced: `server/services/seo.ts` `read_public_catalog`.
  - I22 Custom code comes only from the workspace's settings, which admins change; a publication cannot set its own. Enforced: `server/services/viewer.ts` `reader_settings`.
- sinks: snapshot and page reads, analytics inserts, unlock cookie issue

### S5 Checkout and orders
- paths: `server/api/internal/checkout/**`, `server/api/internal/orders/**`, `server/services/orders.ts`, `components/flipbook_viewer/panels/cart/**`, `screens/sales/**`
- reached by: P1 (place), P5–P8 (read and update)
- input: publication id, email, name, phone, note, SKUs and quantities, code id, code, checkout token
- invariants:
  - I23 Codes and orders only for a public, unlocked publication whose workspace has products and orders on. Enforced: `server/services/orders.ts` `orderable_publication`.
  - I24 An order needs an unexpired checkout token (stored hashed) issued for the same publication. Enforced: `server/api/internal/checkout/place_order.ts` `place_order`.
  - I25 Line titles and prices come from the workspace's active products, not the request; quantity per SKU is capped at 99. Enforced: `place_order.ts` `place_order`.
  - I26 Codes allow 5 tries each; code requests and verifies are limited per IP and per email. Enforced: `server/api/internal/checkout/verify_code.ts` `verify_checkout_code`, `request_code.ts`.
  - I27 Reading an order needs viewer and changing it needs editor in the order's workspace. Enforced: `server/services/orders.ts` `find_order`.
- sinks: order insert, buyer email, order status and external id updates

### S6 Uploads and file storage
- paths: `server/api/internal/uploads/**`, `server/api/internal/files/**`, `server/services/uploads.ts`, `server/services/multipart.ts`, `server/services/storage.ts`, `server/services/s3.ts`, `components/media_library/**`
- reached by: P1 (file reads), P3, P6
- input: upload key, part number, file bytes, declared type and size, storage key path in `/files/*key`
- invariants:
  - I28 Upload keys are random UUIDs; the sidecar records the uploader, and only that user can send parts, complete or use the upload. Enforced: `server/services/uploads.ts` `load_upload`, `KEY_RE`, `require_completed_upload`.
  - I29 Content types come from an allowlist with a size limit each; a PDF must start with `%PDF-`, locally and in the bucket. Enforced: `types/enums.ts` `UPLOAD_CONTENT_TYPES`, `max_upload_bytes`; `server/api/internal/uploads/receive.ts` `receive_upload`; `server/services/uploads.ts` `check_remote_upload`.
  - I30 A storage key matches `^[a-zA-Z0-9/_.-]+$`, has no `..`, and resolves inside the storage directory. Enforced: `server/services/storage.ts` `resolve_key`.
  - I31 `/files/*` serves only page images, media and the sample photos, after `may_read`: page images of drafts, archived or locked publications and original media go to the team only. PDFs, feeds, uploads and saved emails have no address. With a bucket the answer is a redirect to a signed URL. Enforced: `server/api/internal/files/serve.ts` `may_read`.
- sinks: disk writes and reads under `local/storage`, bucket puts, signed URL issue, file streaming

### S7 Feed import and outbound fetches
- paths: `server/api/internal/feeds/**`, `server/services/feeds.ts`, `server/services/feed_parser.ts`, `server/services/catalog/images.ts`, `server/services/public_fetch.ts`, `worker/jobs/feed_sync.ts`, `screens/feed/**`, `screens/feeds/**`, `screens/new_feed/**`
- reached by: P2, P3, P6, P7
- input: feed URL, feed file, CSV / TSV / XML content, column mapping, image URLs, HTTP responses and redirects
- invariants:
  - I32 A feed URL must be `http(s)`; its fetch stops after 60 s or 100 MB. Enforced: `server/services/feed_parser.ts` `fetch_feed_text`.
  - I33 Feed and image fetches refuse loopback, private, link-local and other non-public addresses on every redirect hop, and connect to the address that was checked. Enforced: `server/services/public_fetch.ts` `fetch_public`, `is_private_address`.
  - I34 An imported product keeps its link only if `http(s)`, and images only if absolute `http(s)` or a same-site path. Enforced: `server/services/feed_parser.ts` `map_row`.
  - I35 Creating a feed, or previewing a saved feed, needs admin in its workspace. Enforced: `server/api/internal/feeds/create.ts`, `server/services/feeds.ts` `require_feed`.
- sinks: outbound HTTP from the server, XML and CSV parsing, product upserts

### S8 Worker and jobs
- paths: `worker/**`, `server/services/jobs.ts`, `instrumentation.ts`, `scripts/start_local.mjs`, `scripts/dev_local.mjs`, `scripts/local_env.mjs`
- reached by: P6 through queued jobs and their files
- input: job rows, PDF and image bytes, feed contents
- invariants:
  - I36 The worker has no address of its own; it starts with the server, not in tests or builds. Enforced: `instrumentation.ts` `register`.
- sinks: mupdf and sharp on uploaded files, storage writes, scheduled publishing, feed fetches

### S9 Reader client
- paths: `components/flipbook_viewer/**`, `common/viewer_script.ts`, `common/hotspots.ts`, `types/overlay.ts`, `types/catalog.ts`
- reached by: P1 (as victim), P6, P7 (as authors), P2 (feed product data)
- input: overlay JSON, hotspot actions, product cards, custom code, video and external URLs
- invariants:
  - I39 Custom code runs only in a hidden iframe with `sandbox="allow-scripts"` (no same-origin) and never in preview. Enforced: `components/flipbook_viewer/reader.tsx` `Reader`.
  - I40 Link actions accept only `http(s)`, `mailto:` or `tel:`; external overlays only `http(s)`. Enforced: `types/overlay.ts` link URL schema, `web_url`.
  - I41 Video embeds are rebuilt from parsed YouTube or Vimeo ids on fixed hosts. Enforced: `common/hotspots.ts`.
- sinks: `window.location.assign`, `window.open`, iframes, `srcDoc`

## Global invariants
- G0 Pages send a Content-Security-Policy; the studio cannot be framed by other sites, the reader can. Enforced: `next.config.ts`.
- G1 Workspace access is decided on the server by `check_role` with the order viewer < editor < admin < owner. Enforced: `server/auth/session.ts` `check_role`, `common/roles.ts` `has_role`.
- G2 Session tokens, reset tokens, login challenges and checkout codes and tokens are stored only as hashes. Enforced: `server/services/password.ts` `hash_token`.
- G3 Request bodies are parsed with zod schemas before use. Enforced: `server/http/responses.ts` `parse_body`.
- G4 SQL goes through drizzle or the `sql` tag with bound parameters. Enforced: `server/db/client.ts` `query`.
- G5 Rate limit counts live in the shared `rate_limits` table, keyed by the address that the owner's outermost proxy wrote (`TRUST_PROXY`). Enforced: `server/http/rate_limit.ts` `rate_limit`, `count_hit`, `client_ip`.
