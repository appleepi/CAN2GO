// Database tests against the local Postgres 16 cluster (scripts/db/local.sh).
// Run with `npm run test:db`, which starts and resets the cluster first.
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["tests/db/**/*.test.ts"],
    // One file at a time: the tests share one database.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
