// @ts-check
/**
 * The pure parts of scripts/make-admin.mjs, so they can be unit-tested
 * (lib/auth/make-admin.test.ts) without a Supabase project.
 */

/** Same rule as lib/env.ts: empty values and obvious placeholders don't count. @param {string | undefined} value */
export function isPlaceholder(value) {
  if (!value) return true;
  const v = value.trim().toLowerCase();
  return v === "" || v.includes("placeholder") || v.startsWith("your-") || v.startsWith("<");
}

/**
 * The email from the command line (`npm run make-admin -- owner@example.com`), or null.
 * @param {string[]} args process.argv.slice(2)
 */
export function parseEmail(args) {
  const email = (args[0] ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/**
 * The Supabase URL and secret key from the environment, or null when either is
 * missing or a placeholder. Never returns or prints the key otherwise.
 * @param {Record<string, string | undefined>} env
 * @returns {{ url: string, secretKey: string } | null}
 */
export function readConfig(env) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = env.SUPABASE_SECRET_KEY;
  if (isPlaceholder(url) || isPlaceholder(secretKey) || !URL.canParse(url ?? "")) return null;
  return { url: /** @type {string} */ (url), secretKey: /** @type {string} */ (secretKey) };
}

/**
 * Finds a user by email, page by page, through a `listPage(page)` function that
 * returns `{ users, error }` like supabase.auth.admin.listUsers.
 * @param {(page: number) => Promise<{ users: Array<{ id: string, email?: string | null }>, error: { message: string } | null }>} listPage
 * @param {string} email
 * @param {number} perPage
 */
export async function findUserByEmail(listPage, email, perPage = 1000) {
  for (let page = 1; page <= 100; page++) {
    const { users, error } = await listPage(page);
    if (error) throw new Error(`could not list users: ${error.message}`);
    const match = users.find((u) => (u.email ?? "").toLowerCase() === email);
    if (match) return match;
    if (users.length < perPage) return null;
  }
  return null;
}
