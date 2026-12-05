// @ts-check
/**
 * Removes the DEMO data through public.clear_demo_data() (plan §9 seed note,
 * D-88): demo ledger entries and orders, demo customers and their credit
 * accounts, demo dishes and categories. Demo dishes and categories that real
 * orders use are kept (and counted). Settings, real rows and the activity log
 * stay. The admin can do the same at /staff/data.
 *
 *   npm run demo:clear -- --local   the local test database (scripts/db/local.sh)
 *   npm run demo:clear              a Supabase project: reads NEXT_PUBLIC_SUPABASE_URL
 *                                   and SUPABASE_SECRET_KEY from the environment or
 *                                   .env.local, and also removes the deleted dishes'
 *                                   photo files from the menu-photos bucket.
 *
 * The secret key is never printed. App code never imports this file (§12).
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { readConfig } from "./make-admin-lib.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = "demo:clear";

/** @param {string} message @returns {never} */
function fail(message) {
  console.error(`${SCRIPT}: ${message}`);
  process.exit(1);
}

/** @param {Record<string, number> | undefined} counts */
function countsText(counts) {
  const parts = Object.entries(counts ?? {})
    .filter(([, n]) => Number(n) > 0)
    .map(([k, n]) => `${n} ${k.replace(/_/g, " ")}`);
  return parts.length > 0 ? parts.join(", ") : "nothing";
}

if (process.argv.includes("--local")) {
  const result = spawnSync(
    "bash",
    [path.join(REPO_ROOT, "scripts/db/local.sh"), "psql", "-At", "-c", "select public.clear_demo_data()::text"],
    { encoding: "utf8" },
  );
  if (result.status !== 0) fail(`psql on the local test database failed:\n${result.stderr}`);
  const out = JSON.parse(result.stdout.trim().split("\n").at(-1) ?? "{}");
  console.log(`${SCRIPT}: deleted ${countsText(out.deleted)} from the local test database.`);
  if (countsText(out.kept) !== "nothing") console.log(`${SCRIPT}: kept ${countsText(out.kept)} that real orders use.`);
  process.exit(0);
}

const config = readConfig(process.env);
if (!config) fail("set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local or the environment (see .env.example), or use --local.");

const supabase = createClient(config.url, config.secretKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const { data, error } = await supabase.rpc("clear_demo_data");
if (error) fail(`clear_demo_data failed: ${error.message} (are the migrations applied?)`);

const result = /** @type {{ deleted?: Record<string, number>, kept?: Record<string, number>, photo_paths?: unknown[] }} */ (data ?? {});
const paths = (result.photo_paths ?? []).filter((p) => typeof p === "string");
for (let i = 0; i < paths.length; i += 100) {
  const { error: removeError } = await supabase.storage.from("menu-photos").remove(/** @type {string[]} */ (paths.slice(i, i + 100)));
  if (removeError) fail(`rows deleted, but removing photo files failed: ${removeError.message}`);
}
console.log(`${SCRIPT}: deleted ${countsText(result.deleted)} and ${paths.length} photo files.`);
if (countsText(result.kept) !== "nothing") console.log(`${SCRIPT}: kept ${countsText(result.kept)} that real orders use.`);
