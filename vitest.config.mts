// Unit tests (pure TypeScript helpers). Run with `npm test`.
// Database tests have their own config: vitest.db.config.mts (`npm run test:db`).
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["lib/**/*.test.ts", "components/**/*.test.{ts,tsx}", "scripts/**/*.test.mjs"],
  },
});
