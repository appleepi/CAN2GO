// @ts-check
/**
 * Loads the DEMO data (plan §9 "Seed data"): supabase/seed.sql.
 *
 *   npm run db:seed -- --local   runs supabase/seed.sql on the local test
 *                                database (scripts/db/local.sh) in one
 *                                transaction
 *
 * For a Supabase project there is no remote path in this script on purpose:
 * open Dashboard -> SQL Editor, paste supabase/seed.sql and run it once, after
 * the migrations (or run it with psql against the project's connection string).
 * The file is safe to run twice: it never adds duplicates or overwrites edits.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SEED_SQL = path.join(REPO_ROOT, "supabase", "seed.sql");

if (!process.argv.includes("--local")) {
  console.error(
    [
      "db:seed: only the local test database is supported here (npm run db:seed -- --local).",
      "For a Supabase project: Dashboard -> SQL Editor, paste supabase/seed.sql and run it once after the migrations,",
      'or: psql "<the project\'s connection string>" -1 -f supabase/seed.sql',
    ].join("\n"),
  );
  process.exit(1);
}

const result = spawnSync("bash", [path.join(REPO_ROOT, "scripts/db/local.sh"), "psql", "-1", "-f", SEED_SQL], {
  stdio: "inherit",
});
if (result.status !== 0) {
  console.error("db:seed: psql on the local test database failed (see above). Is it reset? npm run db:local -- reset");
  process.exit(1);
}
console.log("db:seed: settings, 7 categories, 32 DEMO dishes, 12 demo customers, 3 credit accounts and today's 12 demo orders (with their payments), plus 14 days of order history for the reports, are in the local test database.");
