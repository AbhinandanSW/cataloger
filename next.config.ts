import type { NextConfig } from "next";

const next_config: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  // mupdf and PGlite ship WebAssembly + data files; keep them out of the server bundle.
  // (sharp is already on Next's default external list.)
  serverExternalPackages: ["mupdf", "@electric-sql/pglite"],
  // Local data and dev-only folders never belong in a deployed function.
  outputFileTracingExcludes: {
    "*": ["local/**", "tests/**", "docs/**", "worker/cloudflare/**", "worker/Dockerfile", "worker/worker.env", ".bench/**"],
  },
  // Entry point. Later: send signed-in users to their last workspace instead.
  redirects() {
    return [{ source: "/", destination: "/login", permanent: false }];
  },
};

export default next_config;
