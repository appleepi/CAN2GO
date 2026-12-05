#!/usr/bin/env node
/**
 * Fails when a server secret is found in what the browser can download after
 * `next build` (runs automatically as `postbuild`, also on Vercel):
 *   .next/static/**             every client chunk, CSS and build manifest
 *   .next/server/app/**.html|.rsc|.body|.meta   prerendered pages and RSC payloads
 * Checks for sb_secret_ keys, a service_role JWT, the env var's name and the
 * value of SUPABASE_SECRET_KEY when it is set. Prints file names, never secrets.
 *
 *   npm run check:bundle      (needs a build in .next)
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { RULES, scan, scanFiles, valueRule, walk } from "./secret-scan.mjs";

const root = process.cwd();
const staticDir = path.join(root, ".next", "static");
if (!existsSync(staticDir)) {
  console.error("check:bundle: no .next/static. Run `npm run build` first.");
  process.exit(1);
}

// Prerendered output: only the files that are sent to browsers as they are.
const pagesDir = path.join(root, ".next", "server", "app");
const pageFiles = [...walk(pagesDir)].filter((f) => /\.(html|rsc|body|meta)$/.test(f));

const rules = [...RULES];
const value = valueRule(process.env.SUPABASE_SECRET_KEY);
if (value) rules.push(value);

const { files, findings } = scan([staticDir], rules);
const { findings: pageFindings } = scanFiles(pageFiles, rules);

const all = [...findings, ...pageFindings];
if (all.length > 0) {
  console.error(`check:bundle: FAILED. Server secrets found in browser-visible files:`);
  for (const f of all) console.error(`  ${path.relative(root, f.file)}: ${f.rule}`);
  console.error("Move the code that reads the secret into a server-only module (lib/supabase/admin.ts) and rebuild.");
  process.exit(1);
}
console.log(
  `check:bundle: ok, no server secrets in ${files} static files and ${pageFiles.length} prerendered files` +
    (value ? " (including the value of SUPABASE_SECRET_KEY)" : ""),
);
