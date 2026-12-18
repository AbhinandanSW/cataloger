# Going live

How WizCatalog runs in production, and how to set it up from scratch. About an hour the first time.

| Part | Service | What it does |
|---|---|---|
| Website and API | **Vercel** | Studio, reader, embeds, API |
| Database | **Supabase** Postgres | Everything except files, plus the job queue |
| Files and CDN | **Cloudflare R2** | PDFs, page images, media; served from your own subdomain |
| Background worker | **Cloudflare Containers** | PDF conversion, auto hotspots, feed syncs, scheduled publishing |
| Domain and DNS | **Cloudflare** | `yourdomain.com`, `files.yourdomain.com` |
| Email | **Resend** | Password reset and security emails |

```
Browser ──► Vercel (Next.js) ──► Supabase Postgres ◄── worker container (Cloudflare)
   │              │  queues a job, then POST /run ──► Cloudflare Worker ──► wakes the container
   │              └─ signed upload URL
   └── uploads PDFs straight to R2; loads page images from files.yourdomain.com (R2 + CDN)
```

Every setting is an environment variable; `.env.example` lists them all. Secrets go in each
service's dashboard (or a local `.env` that git ignores), never in the repository or a chat.

---

## 1. Supabase (database)

1. Create a project at supabase.com. Region: the one closest to your readers (for India, **Mumbai, ap-south-1**). Save the database password in a password manager.
2. **Project > Connect**. Copy two connection strings, filling in the password:
   - **Transaction pooler** (port **6543**): for Vercel.
   - **Session pooler** (port **5432**): for migrations and the worker.
3. On your computer, put the session pooler URL in `.env` as `DATABASE_URL` and create the tables:
   ```bash
   npm run db:migrate
   ```
   Run this again whenever a release adds files to `server/db/migrations/`, **before** deploying it.
4. Backups: the free plan has none. On **Pro ($25/month)** Supabase takes daily backups (7 days kept), and the project never pauses for inactivity. Move to Pro before the first paying client.

`npm run db:seed` refuses to run against a hosted database (its demo password is public). Create real accounts with Sign up on the live site.

## 2. Cloudflare R2 (files)

1. **R2 Object Storage > Create bucket**: `flipbook-files`.
2. **Manage API tokens > Create API token**: *Object Read & Write*, only this bucket. Copy the Access Key ID and Secret.
3. Bucket **Settings > CORS policy** (browsers upload straight to the bucket):
   ```json
   [{ "AllowedOrigins": ["https://yourdomain.com", "http://localhost:3000"],
      "AllowedMethods": ["GET", "PUT", "HEAD"], "AllowedHeaders": ["*"],
      "ExposeHeaders": ["ETag"], "MaxAgeSeconds": 3600 }]
   ```
4. Bucket **Settings > Custom Domains > Connect domain**: `files.yourdomain.com` (needs the domain on Cloudflare, step 4). Until then the bucket's r2.dev link works for testing.
5. Settings:
   ```
   S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
   S3_REGION=auto
   S3_BUCKET=flipbook-files
   S3_ACCESS_KEY_ID=…
   S3_SECRET_ACCESS_KEY=…
   FILES_PUBLIC_URL=https://files.yourdomain.com
   ```
   Page images and media are public at `FILES_PUBLIC_URL` (their paths contain random ids). Uploaded PDFs and other files stay private and are served through short-lived signed links.

   Published catalogs store their image addresses, so if `FILES_PUBLIC_URL` ever changes, publish each catalog again.

## 3. Resend (email)

1. resend.com > **Domains > Add domain** `yourdomain.com`. Add the DNS records it shows in Cloudflare (DNS only).
2. **API Keys > Create**. Settings:
   ```
   RESEND_API_KEY=re_…
   MAIL_FROM=WizCatalog <no-reply@yourdomain.com>
   ```
Without these, emails are printed in the server log instead (fine locally, not in production).

## 4. Domain (Cloudflare)

Buy the domain in Cloudflare (**Domain Registration**), or move an existing one to Cloudflare's nameservers.
Records are added in the steps for Vercel (5), R2 (2.4) and Resend (3).

## 5. GitHub and Vercel (website)

1. Push the repository to a **private** GitHub repo.
2. vercel.com > **Add New > Project** > import the repo. Framework: Next.js (detected). Build command: default.
3. **Settings > Environment Variables** (Production and Preview):
   ```
   APP_URL=https://yourdomain.com
   DATABASE_URL=<transaction pooler URL, port 6543>
   DATABASE_POOL_MAX=3
   S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, FILES_PUBLIC_URL
   RESEND_API_KEY, MAIL_FROM
   WORKER_SECRET, WORKER_WAKE_URL   (after step 6)
   ```
4. **Settings > Domains > Add** `yourdomain.com` (and `www`). Vercel shows a record; add it in Cloudflare DNS with the proxy **off** (grey cloud, "DNS only"), as Vercel recommends.
5. Hobby (free) is for non-commercial use: fine for building and demos. Move to **Pro ($20/month)** before paying clients use it.

## 6. Cloudflare Containers (background worker)

Needs the Workers Paid plan ($5/month) and Docker Desktop running on your computer (wrangler builds the image).

```bash
cd worker/cloudflare
npm install
npx wrangler login
```
Add the secrets (each command asks for the value):
```bash
npx wrangler secret put WORKER_SECRET
npx wrangler secret put DATABASE_URL
npx wrangler secret put S3_ENDPOINT
npx wrangler secret put S3_BUCKET
npx wrangler secret put S3_ACCESS_KEY_ID
npx wrangler secret put S3_SECRET_ACCESS_KEY
npx wrangler secret put FILES_PUBLIC_URL
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put MAIL_FROM
npx wrangler secret put APP_URL
```
- `WORKER_SECRET`: a long random string, the same one you give Vercel: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
- `DATABASE_URL`: the session pooler URL (port 5432).

Deploy:
```bash
npx wrangler deploy
```
It prints the Worker's address, like `https://flipbook-worker.<you>.workers.dev`. Put it in Vercel as `WORKER_WAKE_URL` and redeploy the website.

How it behaves: the website wakes the container right after it queues a job; a cron every 10 minutes also wakes it for feed syncs, scheduled publishing and anything a wake-up missed. It sleeps a minute after the queue is empty and is never put to sleep mid-conversion. Logs: `npx wrangler tail`.

Instance size is set in `worker/cloudflare/wrangler.jsonc` (`standard-3`, 8 GiB). Large PDFs need the memory; check Cloudflare's current instance types and prices.

**Alternative host for the worker:** the same `worker/Dockerfile` runs on Railway, Render or Fly.io. There, run it always on with `npm run worker` (it polls the queue) and leave `WORKER_WAKE_URL` empty.

## 7. Check it works

1. Open `https://yourdomain.com`, sign up, create a workspace.
2. Upload a PDF. In the browser's network tab the upload goes to `…r2.cloudflarestorage.com`. Conversion progress should start within a few seconds (container start-up), then pages appear.
3. Publish it and open the public link. Page images load from `files.yourdomain.com`.
4. **Account > Two-step login**: turn it on with an authenticator app; sign out and back in.
5. **Forgot password**: the email arrives from `MAIL_FROM`.
6. `https://yourdomain.com/sitemap.xml` lists the live catalog; the catalog link shows a preview with its cover when pasted into WhatsApp or Slack.

## Local development

Nothing to set up: `npm run dev` uses an embedded Postgres in `local/db`, files in `local/storage`, and starts the worker next to Next.js. Put `DATABASE_URL` and the `S3_*` settings in `.env` to develop against the real services instead; then `npm run dev` also starts the worker as its own process.

## Monthly cost at launch

| | Start | With first paying clients |
|---|---|---|
| Vercel | $0 (Hobby) | $20 (Pro) |
| Supabase | $0 (Free) | $25 (Pro, backups) |
| Cloudflare Workers Paid + container use + R2 | about $5–10 | grows with use; R2 downloads are free |
| Resend | $0 (3,000 emails/month) | $0–20 |
| Domain | about $10–15 a year | |

## Not in this release

- **Custom domains per client** (e.g. `catalog.client.com`): planned with the agency features.
- **Image links for password-protected catalogs** are not signed: their page images are public at hard-to-guess addresses. Protected catalogs' images through signed links is planned.
- **Sign-in rate limiting** beyond the two-step code limit: add before a public launch (e.g. Vercel Firewall rules or a limit per IP).
