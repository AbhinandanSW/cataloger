# Demo on Vercel (free, no domain)

> Describes the earlier cloud design (Postgres, separate worker, cloud storage). The app now runs as one
> process with SQLite: see [deploy.md](deploy.md). Kept for reference.

The whole product on free plans at `https://<project>.vercel.app`, to test before buying a
domain. Production setup (own domain, Cloudflare R2, paid plans): [deploy.md](deploy.md).

| Part | Where (free) |
|---|---|
| Website and API | Vercel Hobby |
| Database and files | Supabase Free (the app creates its file bucket itself) |
| Background worker (PDF conversion, feeds, schedules) | Render Free |
| Email (optional) | A Gmail account |

## The values you need

| Variable | Where to get it | Vercel | Render | Local `.env` |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase > **Project Settings > Data API** > Project URL | ✓ | ✓ | ✓ |
| `SUPABASE_SECRET_KEY` | Supabase > **Project Settings > API Keys** > Secret keys > create or reveal (`sb_secret_…`) | ✓ | ✓ | ✓ |
| `DATABASE_URL` | Supabase > **Connect** (top bar) > Connection string. Replace `[YOUR-PASSWORD]` | Transaction pooler (port 6543) | Session pooler (port 5432) | Session pooler (5432) |
| `DATABASE_POOL_MAX` | `3` | ✓ | | |
| `APP_URL` | Your Vercel address, e.g. `https://cataloger.vercel.app` | ✓ | ✓ | `http://localhost:3000` |
| `WORKER_SECRET` | Make one: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` | ✓ | ✓ (same value) | |
| `WORKER_WAKE_URL` | Your Render address, e.g. `https://cataloger-worker.onrender.com` | ✓ | | |
| `PDF_WORKERS` | `0` | | ✓ | |
| Email: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | See "Email" below | optional | optional | optional |
| `PLATFORM_ADMIN_EMAILS` | Your own sign-in email: lets you change plans and limits in Settings > Plan & usage | ✓ | | ✓ |
| `DEFAULT_PLAN` | Plan for new workspaces: `free` (default), `standard`, `commerce`, `agency` | optional | | optional |

- Forgot the database password: Supabase > **Project Settings > Database > Reset database password**.
- The **secret key** and **database password** are like admin passwords: put them only in these dashboards and your local `.env` (git ignores it). Never in code or chat. The publishable key is not used by this app.
- Files: the app creates a public bucket `flipbook-files` on first upload. Supabase Free accepts files up to **50 MB**, and the app tells users before they upload anything bigger.

## Steps

Do Render first: the worker creates the database tables (and updates them after each release) when it starts, so there is no separate migration step.

### 1. Render (worker)

1. render.com > **New > Web Service** > connect GitHub > pick the repository.
2. **Language: Docker**. **Dockerfile Path: `./Dockerfile.worker`**. **Instance Type: Free**.
3. **Environment Variables**: the Render column above.
4. **Advanced > Health Check Path: `/health`**. Create the service and wait for "Live".
5. Open `https://<name>.onrender.com/health` in a browser. `"ok": true` means the database tables are ready. Otherwise `"problem"` says what to fix (wrong `DATABASE_URL`, paused Supabase project, missing `WORKER_SECRET`); fix the setting in Render and it retries by itself every 30 seconds.
6. Copy its address (`https://<name>.onrender.com`) for Vercel's `WORKER_WAKE_URL` (next step).
7. Keep it awake and run scheduled publishing: at **cron-job.org** (free) create a job:
   - URL `https://<name>.onrender.com/tick`, **every 10 minutes**
   - Advanced > Request method **POST**, header `Authorization` = `Bearer <WORKER_SECRET>`

How it works: after an upload, Vercel calls the worker's `/run`. A sleeping free service takes about a minute to wake, and on waking it processes everything waiting. The free instance is small (512 MB, a fraction of a CPU), so a 20-page PDF takes a minute or two.

Instead of Render, you can run the worker on your own computer while testing: with the local `.env` filled in, `npm run worker` (create the tables first with `npm run db:migrate`). Both can run at once; they share the queue safely.

If the Render deploy itself fails (build or start), open the service's **Logs**, copy the last 30 lines, and send them over.

### 2. Vercel

1. vercel.com > your project > **Settings > Environment Variables**. Add the Vercel column above, for **Production** and **Preview**.
2. **Deployments** > newest > **⋯ > Redeploy**. Settings only apply to new deployments.

### 3. Push the latest code

Render and Vercel build what is on GitHub's `main`. After pulling new changes here, push them; both redeploy by themselves.

### 4. Email (optional)

Password-reset and two-step emails. Without it the app still works; the emails just are not sent (on Vercel you would not see them).

1. Google Account > **Security** > turn on **2-Step Verification**.
2. Search the account settings for **App passwords** > create "Flipbook" > copy the 16 characters.
3. `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER=you@gmail.com`, `SMTP_PASS=<app password>`, `MAIL_FROM=WizCatalog <you@gmail.com>`

### 5. Try the demo

On `https://<project>.vercel.app`:
1. **Sign up**, create a workspace.
2. **Upload PDF** (under 50 MB). The worker converts it; pages appear.
3. Add hotspots, **Publish**, open the public link and share it.
4. **Account > Two-step login**, **Forgot password** (needs email), Settings > Viewer > GA4.

If something fails: Vercel > the deployment > **Logs**; Render > the service > **Logs**. Send me the error lines.

## Limits of the free setup

- 50 MB per file, 1 GB of files in total; no backups.
- Supabase Free pauses after 7 days without use: Supabase > project > **Restore**.
- Vercel Hobby is for non-commercial use: fine for demos, not for paying clients.
