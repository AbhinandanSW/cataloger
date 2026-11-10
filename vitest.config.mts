import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname) },
  },
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    exclude: ["node_modules", ".next"],
    setupFiles: ["./tests/setup.ts"],
    // PDF rendering runs in-process; several test files converting at once can be slow.
    testTimeout: 30_000,
  },
});
