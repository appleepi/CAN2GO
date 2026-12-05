// @ts-check
/**
 * Promotes an existing account to admin: how the first owner account is made
 * on a new Supabase project (plan §9 seed note, README).
 *
 *   npm run make-admin -- owner@example.com
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY from the environment or
 * .env.local. The secret key bypasses RLS, so run this only on a trusted
 * machine. It never prints the key. App code never imports this file (§12).
 *
 * The account must exist: register at /register first (accounts can't be
 * added in the Supabase dashboard, because sign-up needs privacy consent).
 */
import { createClient } from "@supabase/supabase-js";
import { findUserByEmail, parseEmail, readConfig } from "./make-admin-lib.mjs";

/** @param {string} message @returns {never} */
function fail(message) {
  console.error(`make-admin: ${message}`);
  process.exit(1);
}

const email = parseEmail(process.argv.slice(2));
if (!email) fail("usage: npm run make-admin -- <email>");

const config = readConfig(process.env);
if (!config) {
  fail("set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local or the environment (see .env.example).");
}

const supabase = createClient(config.url, config.secretKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const PER_PAGE = 1000;
let user;
try {
  user = await findUserByEmail(
    async (page) => {
      const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: PER_PAGE });
      return { users: data?.users ?? [], error };
    },
    email,
    PER_PAGE,
  );
} catch (error) {
  fail(error instanceof Error ? error.message : "could not list users");
}
if (!user) fail(`no account uses ${email}. Register at /register, then run this again.`);

const { data: profile, error: readError } = await supabase
  .from("profiles")
  .select("role, is_active")
  .eq("id", user.id)
  .maybeSingle();
if (readError) fail(`could not read the profile: ${readError.message} (are the migrations applied?)`);
if (!profile) fail(`${email} has no profile. Were the migrations applied before the account was created?`);

if (profile.role === "admin" && profile.is_active) {
  console.log(`make-admin: ${email} is already an active admin.`);
  process.exit(0);
}

const { error: writeError } = await supabase.from("profiles").update({ role: "admin", is_active: true }).eq("id", user.id);
if (writeError) fail(`could not update the profile: ${writeError.message}`);

// The audit trail (§9): IDs and the change, no personal data.
const { error: logError } = await supabase.from("activity_log").insert({
  actor_id: null,
  action: "user.make_admin_script",
  entity: "profile",
  entity_id: user.id,
  details: { from: profile.role, was_active: profile.is_active },
});
if (logError) console.warn(`make-admin: promoted, but the activity log entry failed: ${logError.message}`);

console.log(`make-admin: ${email} is now an active admin. Sign in again to open /staff.`);
