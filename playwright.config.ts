/**
 * Playwright end-to-end tests (`npm run test:e2e`). Chromium only on this build
 * machine (BUILD_ENV §5); Firefox and WebKit are checked in Phase 7 where available.
 *
 * Two projects, each with its own server:
 *   - "prod": `next build` + `next start`, the real production output: public
 *     pages, no horizontal scroll, security headers, /dev/ui answering 404.
 *   - "dev":  `next dev`, only for the /dev/ui gallery (it 404s in production).
 *
 * Both servers use placeholder Supabase values, so the app must fail soft.
 * Screenshots go to /tmp/can2go-shots (override with SHOTS_DIR).
 * The accessibility and layout passes (Phase 7) have their own config,
 * playwright.a11y.config.ts; `npm run test:e2e` runs both.
 * To iterate on a spec against servers you started yourself:
 *   E2E_REUSE=1 E2E_PROD_PORT=3201 E2E_DEV_PORT=3202 npx playwright test e2e/<spec>
 * The browser comes from PLAYWRIGHT_BROWSERS_PATH; @playwright/test is pinned
 * to the version that matches the preinstalled build.
 */
import { execSync } from "node:child_process";
import { defineConfig, devices } from "@playwright/test";

/** Asks the OS for a free port (synchronously, so the config stays simple). */
function freePort(): string {
  return execSync(
    `node -e "const s=require('net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})"`,
  )
    .toString()
    .trim();
}

// Pick the ports once in the main process; test workers inherit process.env.
process.env.E2E_PROD_PORT ??= freePort();
process.env.E2E_DEV_PORT ??= freePort();
const prodPort = Number(process.env.E2E_PROD_PORT);
const devPort = Number(process.env.E2E_DEV_PORT);

const serverEnv: Record<string, string> = {
  ...(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined)) as Record<string, string>),
  NEXT_TELEMETRY_DISABLED: "1",
  // Placeholders: the app must build and render without a backend (plan §10).
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "placeholder-publishable-key",
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1, // 2 CPUs here; keep it gentle
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"]],
  timeout: 60_000,
  use: {
    ...devices["Desktop Chrome"],
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "prod",
      testMatch: /(public|accounts|accounts-live|cart|orders)\.spec\.ts/,
      use: { baseURL: `http://127.0.0.1:${prodPort}` },
    },
    {
      name: "dev",
      testMatch: /(dev-ui|dev-screens|menu|checkout|credit|reports|admin-tools)\.spec\.ts/,
      use: { baseURL: `http://127.0.0.1:${devPort}` },
    },
  ],
  webServer: [
    {
      name: "prod",
      command: `npm run build && npm run start -- --hostname 127.0.0.1 --port ${prodPort}`,
      url: `http://127.0.0.1:${prodPort}`,
      env: { ...serverEnv, NODE_ENV: "production" },
      timeout: 300_000,
      reuseExistingServer: !!process.env.E2E_REUSE,
    },
    {
      name: "dev",
      command: `npm run dev -- --hostname 127.0.0.1 --port ${devPort}`,
      url: `http://127.0.0.1:${devPort}/dev/ui`,
      env: { ...serverEnv, NODE_ENV: "development" },
      timeout: 300_000,
      reuseExistingServer: !!process.env.E2E_REUSE,
    },
  ],
});
