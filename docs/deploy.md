# Hosting WizCatalog

One Node 24 process on one computer or server. Run exactly one: the database is a SQLite file
on the local disk (not a network drive) and the worker is part of the process.

## On your own computer

`npm start`. It listens on 127.0.0.1 only. `npm start -- --lan` lets others on your network
open it; use that only on a network you trust, since it is plain http.

## On a server, for the internet

1. Install Node 24, copy the repository, run `npm ci`.
2. Create `.env`:
   ```
   APP_URL=https://catalogs.example.com
   TRUST_PROXY=1
   ```
   `APP_URL` makes cookies https-only and is the address used in links. `TRUST_PROXY` is the
   number of your own proxies in front; without it all visitors share one limit for wrong
   passwords, orders and sign-ups.
3. Keep `npm start` running with systemd, pm2 or similar.
4. Put a proxy with https in front. Caddy does the certificate by itself:
   ```
   catalogs.example.com {
     reverse_proxy 127.0.0.1:3000
   }
   ```
   With nginx, also set `client_max_body_size 32m` (large PDFs go up in 16 MB parts) and pass
   `Host` and `X-Forwarded-For`.
5. Set `SMTP_HOST` and the other mail settings, or nobody can reset a password by email.

Anyone who can open the site can create an account and a workspace of their own. There is no
approval step, so keep the site behind a VPN or a proxy login if that is not wanted.

## Files in a bucket (optional)

Fill in the `S3_*` settings (Amazon S3, Cloudflare R2, MinIO). Keep the bucket private and add
this CORS rule, since browsers upload straight to it:

```json
[{ "AllowedOrigins": ["https://catalogs.example.com"],
   "AllowedMethods": ["GET", "PUT", "HEAD"], "AllowedHeaders": ["*"],
   "ExposeHeaders": ["ETag"], "MaxAgeSeconds": 3600 }]
```

Switching from the folder to a bucket does not move existing files; copy them first with the
same paths.

## Backups and restore

`local/backups` gets a copy of the database every day (last 7). Copy it and `local/storage` to
another disk. To restore: stop the app, delete `app.db-wal` and `app.db-shm`, replace
`local/app.db` with the backup, start the app.

## Updating

Stop the app, copy `local/app.db`, get the new code, run `npm ci` and `npm start`. Database
changes are applied at the start.

## Check it works

`/api/internal/health` answers 200. Upload a PDF, publish it, open the public link in a private window.
