import type { NextConfig } from "next";

const is_dev = process.env.NODE_ENV === "development";

/** Object storage, when it is used: the browser uploads to it and loads files from it directly. */
const storage_origins = [process.env.S3_ENDPOINT, process.env.FILES_PUBLIC_URL].flatMap((url) => (url && URL.canParse(url) ? [new URL(url).origin] : []));

const policy = (rules: Record<string, string[]>) =>
  Object.entries(rules)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");

const shared_rules = {
  "default-src": ["'self'"],
  "style-src": ["'self'", "'unsafe-inline'"],
  "font-src": ["'self'", "data:"],
  // Product photos come from the addresses in customers' feeds.
  "img-src": ["'self'", "data:", "blob:", "http:", "https:"],
  "media-src": ["'self'", "blob:", "http:", "https:"],
  "worker-src": ["'self'", "blob:"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'"],
};
// Next.js puts small inline scripts in every page; development also needs eval and a websocket.
const inline_scripts = ["'self'", "'unsafe-inline'", ...(is_dev ? ["'unsafe-eval'"] : [])];
const own_connections = ["'self'", ...storage_origins, ...(is_dev ? ["ws:"] : [])];

/** The studio: talks to this server only, and no other site may put it in a frame. */
const STUDIO_POLICY = policy({
  ...shared_rules,
  "script-src": inline_scripts,
  "connect-src": own_connections,
  "frame-src": ["'self'"],
  "frame-ancestors": ["'self'"],
});

/**
 * The public reader: made to be embedded on other sites. A workspace's custom code runs in a
 * sandboxed frame that inherits this policy and may call the shop's own services; hotspots open
 * videos and pages from other sites.
 */
const READER_POLICY = policy({
  ...shared_rules,
  "script-src": [...inline_scripts, "https:"],
  "connect-src": [...own_connections, "http:", "https:"],
  "frame-src": ["'self'", "http:", "https:"],
  "frame-ancestors": ["*"],
});

const next_config: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // mupdf ships WebAssembly, and PGlite (only used to import data of an earlier version) data
  // files; keep them out of the server bundle. (sharp is already on Next's default external list.)
  serverExternalPackages: ["mupdf", "@electric-sql/pglite"],
  outputFileTracingExcludes: {
    "*": ["local/**", "tests/**", "docs/**", ".bench/**"],
  },
  // Entry point. Later: send signed-in users to their last workspace instead.
  redirects() {
    return [{ source: "/", destination: "/login", permanent: false }];
  },
  headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: STUDIO_POLICY },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      // Later rules win for the same header.
      { source: "/v/:path*", headers: [{ key: "Content-Security-Policy", value: READER_POLICY }] },
      { source: "/c/:path*", headers: [{ key: "Content-Security-Policy", value: READER_POLICY }] },
    ];
  },
};

export default next_config;
