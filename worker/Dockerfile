# The background worker (PDF conversion, auto hotspots, feed syncs, schedules) as a container.
# Used by Cloudflare Containers (worker/cloudflare/wrangler.jsonc), and runs anywhere Docker does
# (Railway, Render, Fly.io, Cloud Run):
#   docker build -f worker/Dockerfile -t flipbook-worker .
#   docker run --env-file .env -e WORKER_SECRET=... -p 8080:8080 flipbook-worker
# The default command is the HTTP worker (wakes on POST /run and /tick, see worker/server.ts).
# For a host that keeps it running all the time instead, use: npx tsx worker/index.ts
FROM node:24-slim

WORKDIR /app
ENV NODE_ENV=production \
    PORT=8080 \
    UV_THREADPOOL_SIZE=8 \
    NODE_OPTIONS=--disable-warning=MODULE_TYPELESS_PACKAGE_JSON

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Only what the worker imports (see .dockerignore).
COPY tsconfig.json ./
COPY server ./server
COPY types ./types
COPY utils ./utils
COPY worker ./worker

USER node
EXPOSE 8080
CMD ["npx", "tsx", "worker/server.ts"]
