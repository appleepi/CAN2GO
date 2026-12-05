// @ts-check
/**
 * Shared bits of the NFR-01 timing scripts (plan §13 Phase 7). They only ever
 * connect to the LOCAL test database (TEST_DATABASE_URL, default: the socket
 * of scripts/db/local.sh), never to a real project.
 */
import pg from "pg";

export const DB_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres@/can2go_test?host=/tmp/can2go-pg&port=54331";

/** A "now" inside opening hours (Tue 1 Dec 2026, 11:30 AM Manila), pinned per session like the DB tests. */
export const PINNED_NOW = "2026-12-01 11:30:00+08";

/** NFR-01: menu and order information within 2 s. */
export const TARGET_MS = 2000;

/** `--name 123` from the command line, or the fallback. */
export function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : fallback;
}

export async function connect() {
  const c = new pg.Client({ connectionString: DB_URL });
  await c.connect();
  return c;
}

/** The value below which p% of the sorted samples fall (nearest rank). */
export function percentile(sorted, p) {
  if (sorted.length === 0) return NaN;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}

/** "p50 3.1 ms · p95 12.4 ms · p99 20.0 ms · max 31.2 ms" from unsorted samples in ms. */
export function summary(samples) {
  const s = [...samples].sort((a, b) => a - b);
  const f = (n) => `${n.toFixed(1)} ms`;
  return {
    p50: percentile(s, 50),
    p95: percentile(s, 95),
    text: `p50 ${f(percentile(s, 50))} · p95 ${f(percentile(s, 95))} · p99 ${f(percentile(s, 99))} · max ${f(s.at(-1) ?? NaN)}`,
  };
}

/**
 * Runs `total` jobs over `clients` connections at once (each connection takes
 * the next job when it is free) and returns the time of each job in ms.
 */
export async function runConcurrently(conns, total, job) {
  const times = [];
  let next = 0;
  const errors = [];
  await Promise.all(
    conns.map(async (conn) => {
      while (next < total) {
        const i = next++;
        const t = performance.now();
        try {
          await job(conn, i);
        } catch (error) {
          errors.push(/** @type {Error} */ (error).message);
        }
        times.push(performance.now() - t);
      }
    }),
  );
  return { times, errors };
}
