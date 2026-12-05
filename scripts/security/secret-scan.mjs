/**
 * Finds server secrets in files the browser can download (plan §12: "A CI
 * check fails the build if [the secret key] appears in client bundles").
 * Used by scripts/security/check-bundle-secrets.mjs (runs after `npm run build`)
 * and unit-tested in lib/security/secret-scan.test.ts.
 *
 * Never prints a secret: findings name the file and the rule only.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/** Patterns that must never reach the browser. */
export const RULES = [
  // Supabase secret API keys (new format)
  { name: "Supabase secret key (sb_secret_…)", test: (text) => /sb_secret_[A-Za-z0-9_-]{8,}/.test(text) },
  // the env var's name: a sign that server code was bundled for the client
  { name: "the name SUPABASE_SECRET_KEY", test: (text) => text.includes("SUPABASE_SECRET_KEY") },
  // a legacy service_role JWT: decode every JWT-shaped token and look at its role
  { name: "a service_role JWT", test: (text) => hasServiceRoleJwt(text) },
];

function hasServiceRoleJwt(text) {
  for (const m of text.matchAll(/eyJ[A-Za-z0-9_-]{5,}\.(eyJ[A-Za-z0-9_-]{5,})\.[A-Za-z0-9_-]*/g)) {
    try {
      const payload = JSON.parse(Buffer.from(m[1], "base64url").toString("utf8"));
      if (payload && payload.role === "service_role") return true;
    } catch {
      // not a JWT
    }
  }
  return false;
}

/** The value of the secret itself (from the build environment), when it is long enough to be meaningful. */
export function valueRule(secret) {
  if (!secret || secret.length < 16 || /placeholder/i.test(secret)) return null;
  return { name: "the value of SUPABASE_SECRET_KEY", test: (text) => text.includes(secret) };
}

const TEXT = /\.(js|mjs|cjs|css|html|json|rsc|txt|map|body|meta)$/i;

export function* walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) yield* walk(full);
    else if (st.isFile() && TEXT.test(name)) yield full;
  }
}

/**
 * Scans `dirs` (e.g. .next/static and the prerendered pages) and returns
 * { files, findings: [{ file, rule }] }.
 */
export function scan(dirs, rules) {
  return scanFiles(dirs.flatMap((dir) => [...walk(dir)]), rules);
}

/** Same as scan() for a list of files. */
export function scanFiles(files, rules) {
  const findings = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const rule of rules) if (rule.test(text)) findings.push({ file, rule: rule.name });
  }
  return { files: files.length, findings };
}
