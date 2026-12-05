/**
 * Phase 7 accessibility and layout passes (plan §11, §13 Phase 7; NFR-04):
 *   - axe-core (WCAG 2.1 A/AA rules) on the public pages of the production
 *     build and on the signed-in screens of the /dev/ui gallery;
 *   - keyboard use: checkout, the order board, dialogs (focus kept inside,
 *     Escape closes, focus goes back), menus, the skip link, visible focus;
 *   - prefers-reduced-motion;
 *   - no horizontal scroll and no overlapping controls at 360, 768 and 1280 px.
 * Same two servers as playwright.config.ts (production build + dev server,
 * placeholder env). Chromium only here: Firefox and WebKit can't be installed
 * on the build machine. Screenshots go to /tmp/can2go-shots/phase7-*.png.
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
      testMatch: /(a11y-public|layout-public)\.spec\.ts/,
      use: { baseURL: `http://127.0.0.1:${prodPort}` },
    },
    {
      name: "dev",
      testMatch: /(a11y-screens|layout-screens)\.spec\.ts/,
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
