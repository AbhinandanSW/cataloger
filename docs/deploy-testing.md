# Test deployment (free, no domain)

Everything on free plans, on a `*.vercel.app` link, to test the whole product before buying a
domain. When you go live for clients, follow [deploy.md](deploy.md) (own domain, Cloudflare R2,
paid plans).

| Part | Service (free) | Notes |
|---|---|---|
| Website and API | Vercel Hobby | `https://<project>.vercel.app` |
| Database | Supabase Free | Pauses after a week without use; resume it in the dashboard |
| Files | Supabase Storage Free | 1 GB in total, **50 MB per file** |
| Email | Gmail (SMTP, app password) | About 500 emails a day |
| Worker | Your computer, or Render Free | See step 5 |

Secrets go in Vercel's and Render's dashboards and in your local `.env` (git ignores it). Never in the repository or a chat.

---

## 1. Supabase database

1. supabase.com > your project > **Connect** (top bar). Copy, with your database password filled in:
   - **Transaction pooler** URL (port 6543): for Vercel.
   - **Session pooler** URL (port 5432): for your computer and the worker.
2. In your local `.env`:
   ```
   DATABASE_URL=<session pooler URL>
   ```
3. Create the tables:
   ```bash
   npm run db:migrate
   ```
   Run it again whenever new files appear in `db/migrations/`, before deploying.

## 2. Supabase Storage (files)

1. **Storage > New bucket**. Name `flipbook-files`, **Public bucket: on**. Leave the file size limit empty (the project limit applies: 50 MB on Free).
2. **Storage > S3 Configuration** (in Storage settings). Make sure the S3 connection is enabled. Copy the **Endpoint** and **Region**.
3. Same page, **Access keys > New access key**. Copy the Access key ID and Secret access key (the secret is shown once).
4. Add to `.env`:
   ```
   S3_ENDPOINT=https://<project-ref>.storage.supabase.co/storage/v1/s3
   S3_REGION=<region shown, e.g. ap-south-1>
   S3_BUCKET=flipbook-files
   S3_ACCESS_KEY_ID=<access key id>
   S3_SECRET_ACCESS_KEY=<secret access key>
   FILES_PUBLIC_URL=https://<project-ref>.supabase.co/storage/v1/object/public/flipbook-files
   STORAGE_MAX_FILE_MB=50
   ```
   Browsers upload straight to the bucket with signed links and load page images from the
   public URL. Uploaded PDFs sit in the same public bucket at random, unlisted addresses: fine for
   testing; the production setup keeps them private.

## 3. Email (Gmail)

Supabase's own email sender only handles Supabase Auth emails (this app has its own sign-in), and it is limited to a few messages an hour. Use a Gmail account for testing:

1. Google Account > **Security** > turn on **2-Step Verification**.
2. Search the account settings for **App passwords** > create one named "Flipbook". Copy the 16-character password.
3. Add to `.env`:
   ```
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_USER=you@gmail.com
   SMTP_PASS=<app password>
   MAIL_FROM=Flipbook Studio <you@gmail.com>
   ```

Check everything locally first: `npm run dev`, then open http://localhost:3000. With `DATABASE_URL` set, the website and worker both use Supabase.

## 4. Vercel

1. vercel.com > **Add New > Project** > import the GitHub repo. Keep the defaults and deploy once; note the address (`https://<project>.vercel.app`).
2. **Settings > Environment Variables**, for Production and Preview:
   ```
   APP_URL=https://<project>.vercel.app
   DATABASE_URL=<transaction pooler URL, port 6543>
   DATABASE_POOL_MAX=3
   S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY,
   FILES_PUBLIC_URL, STORAGE_MAX_FILE_MB
   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM
   WORKER_SECRET, WORKER_WAKE_URL      (only with Render, step 5B)
   ```
3. **Deployments > … > Redeploy** so the settings take effect.

If a build fails, open the deployment, copy the end of the **Build Logs**, and send it over.

## 5. Worker (free)

The worker converts PDFs, adds auto hotspots, syncs feeds and applies scheduled publishing. Without it, uploads stay at "Converting".

### A. On your computer (simplest, for testing)

With `.env` from steps 1–3:
```bash
npm run worker
```
It checks the Supabase job queue every second. Uploads made on the vercel.app site are converted while this runs. Stop it with Ctrl+C.

### B. Render Free (runs without your computer)

1. render.com > **New > Web Service** > connect the GitHub repo.
2. Language **Docker**, Dockerfile path `Dockerfile.worker`, instance type **Free**.
3. **Environment**:
   ```
   DATABASE_URL=<session pooler URL, port 5432>
   S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, FILES_PUBLIC_URL
   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM, APP_URL
   WORKER_SECRET=<long random string>
   PDF_WORKERS=0
   ```
   Make `WORKER_SECRET` with: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
   `PDF_WORKERS=0` converts in one thread: the free instance has 512 MB of memory and a small CPU share.
4. **Settings > Health Check Path**: `/health`. Deploy and copy its address, `https://<name>.onrender.com`.
5. In Vercel add `WORKER_SECRET` (the same value) and `WORKER_WAKE_URL=https://<name>.onrender.com`, then redeploy.
6. Free Render services sleep after 15 minutes without requests. To keep it awake and run schedules, create a free job at **cron-job.org**:
   - URL `https://<name>.onrender.com/tick`, method **POST**, every **10 minutes**
   - Header `Authorization: Bearer <WORKER_SECRET>`

   Render's free allowance (750 hours a month) covers one service running all month.

Converting on the free instance is slow: expect a minute or more for a 20-page PDF. For heavier testing, run option A on your computer at the same time; both share the queue safely.

## 6. Check everything

On `https://<project>.vercel.app`:
1. Sign up, create a workspace, upload a PDF under 50 MB. Pages appear once the worker has run.
2. Publish it; open the public link. Images load from `<project-ref>.supabase.co`.
3. **Forgot password**: the email arrives from your Gmail.
4. **Account > Two-step login**: turn it on, sign out, sign in with the app code.
5. Settings > Viewer: add a GA4 ID, open the catalog, and check GA4 **Realtime** for `flipbook_*` events.
6. `/sitemap.xml` lists the live catalog.

## Limits of this setup

- 50 MB per PDF and 1 GB of files in total (Supabase Free).
- Supabase Free pauses after 7 days without activity; the site shows errors until you press **Restore** in Supabase.
- Vercel Hobby is for non-commercial use: testing only.
- No backups on Supabase Free.
