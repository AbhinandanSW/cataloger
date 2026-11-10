import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  // mupdf and PGlite ship WebAssembly + data files; keep them out of the server bundle.
  // (sharp is already on Next's default external list.)
  serverExternalPackages: ["mupdf", "@electric-sql/pglite"],
  // Entry point. Later: send signed-in users to their last workspace instead.
  redirects() {
    return [{ source: "/", destination: "/login", permanent: false }];
  },
};

export default nextConfig;
