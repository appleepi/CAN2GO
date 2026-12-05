/**
 * proxy.ts rewrites a refused /staff page request to /access-denied and passes
 * the path that was asked for in this request header, so the 403 page's
 * "Sign in" link can come back to it. It only ever feeds that link, through
 * safeNextPath(), so a forged value can't do harm.
 */
export const DENIED_FROM_HEADER = "x-can2go-denied-from";
