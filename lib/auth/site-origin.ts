/**
 * Which origin the auth email links (sign-up confirmation, password reset)
 * point to. Pure, so it can be unit-tested.
 *
 * - NEXT_PUBLIC_SITE_URL (lib/env.ts getSiteUrl) always wins.
 * - In production without it: null, and the action refuses. A link built from
 *   the request's Host header could point a reset email at someone else's site.
 * - In development: http://localhost:3000.
 */
export const DEV_ORIGIN = "http://localhost:3000";

export function authLinkOrigin(siteUrl: string | null, nodeEnv: string | undefined): string | null {
  if (siteUrl) return siteUrl;
  return nodeEnv === "production" ? null : DEV_ORIGIN;
}

/** Shown when an email-link action can't run because the site URL isn't set. */
export const SITE_URL_NOT_CONFIGURED =
  "Email links aren't set up on this site yet (NEXT_PUBLIC_SITE_URL is missing). Ask the canteen to try again later.";
