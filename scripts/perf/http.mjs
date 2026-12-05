// @ts-check
/**
 * NFR-01, the page part on THIS machine (plan §13 Phase 7): times GET requests
 * to a running production build with 50 at a time.
 *
 *   npm run build && npm run start              (in one terminal)
 *   npm run perf:http                           (in another; default http://127.0.0.1:3000)
 *   node scripts/perf/http.mjs --requests 500 --clients 50 [--url http://127.0.0.1:3000]
 *
 * Measures the server's time to the full HTML of the menu page (/) and the help
 * page. With placeholder env values the menu page renders its "didn't load"
 * state (no Supabase), so this times the app server, not the database; the
 * database part is scripts/perf/menu-order.mjs. A deployed app on a phone
 * network is "not verified" until it is deployed.
 */
import { TARGET_MS, arg, summary } from "./lib.mjs";

const urlArg = process.argv.indexOf("--url");
const BASE = urlArg > 0 ? process.argv[urlArg + 1] : (process.env.PERF_BASE_URL ?? "http://127.0.0.1:3000");
const REQUESTS = arg("requests", 500);
const CLIENTS = arg("clients", 50);
const PATHS = ["/", "/help"];

let failed = false;
for (const path of PATHS) {
  const url = new URL(path, BASE).toString();
  const warm = await fetch(url).catch(() => null);
  if (!warm || !warm.ok) {
    console.error(`perf:http: ${url} did not answer 200. Start the production build first (npm run build && npm run start).`);
    process.exit(1);
  }
  await warm.text();
  const times = [];
  let next = 0;
  let errors = 0;
  await Promise.all(
    Array.from({ length: CLIENTS }, async () => {
      while (next < REQUESTS) {
        next++;
        const t = performance.now();
        try {
          const res = await fetch(url);
          await res.text();
          if (!res.ok) errors++;
        } catch {
          errors++;
        }
        times.push(performance.now() - t);
      }
    }),
  );
  const s = summary(times);
  console.log(`GET ${path.padEnd(6)} ${times.length} requests, ${CLIENTS} at a time: ${s.text}${errors ? ` (${errors} errors)` : ""}`);
  if (s.p95 >= TARGET_MS || errors) failed = true;
}
console.log(`target: p95 under ${TARGET_MS} ms -> ${failed ? "FAIL" : "PASS"}`);
if (failed) process.exit(1);
