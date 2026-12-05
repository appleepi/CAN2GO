/**
 * Where to send the user after signing in or following an email link (?next=).
 * Only same-site paths are allowed, so ?next= can't become an open redirect.
 */
export function safeNextPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string") return fallback;
  const next = value.trim();
  // must be a path on this site: "/x", never "//host", "/\host" or "https://..."
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  // no control characters or backslashes anywhere
  if (/[\u0000-\u001f\u007f\\]/.test(next)) return fallback;
  try {
    const url = new URL(next, "http://same.site");
    if (url.origin !== "http://same.site") return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
