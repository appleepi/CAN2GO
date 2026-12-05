/**
 * HTTP security headers for every response (plan §12).
 * Used by next.config.ts `headers()`, so the values are fixed at build time:
 * after changing NEXT_PUBLIC_SUPABASE_URL, rebuild/redeploy.
 *
 * CSP approach (D-09): the installed Next.js docs give two ways
 * (node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md):
 * a per-request nonce set in proxy.ts (every page must render dynamically),
 * or a static policy with 'unsafe-inline' for scripts. CAN2GO uses the static
 * policy so public pages can still be prerendered: 'self' + 'unsafe-inline' for
 * scripts and styles, no 'unsafe-eval' outside `next dev`, and everything else
 * locked down. API calls go to ourselves and the Supabase project over https,
 * plus wss for Realtime (plan §8.4).
 *
 * Pure function (no Next.js or server-only imports), unit-tested.
 */
import { parseSupabasePublicEnv } from "../env";

export type SecurityHeaderOptions = {
  /** `next dev`: allows 'unsafe-eval' (React debugging) and the HMR websocket */
  isDev: boolean;
  /** NEXT_PUBLIC_SUPABASE_URL when a backend is configured, else null */
  supabaseUrl?: string | null;
  /** served over HTTPS (Vercel): adds HSTS and upgrade-insecure-requests */
  https: boolean;
};

export type Header = { key: string; value: string };

/** The origin of a URL ("https://abc.supabase.co"), or null when it isn't a valid http(s) URL. */
export function originOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
  } catch {
    return null;
  }
}

/** The Realtime websocket origin for a Supabase origin (https -> wss, http -> ws). */
export function websocketOriginOf(origin: string | null): string | null {
  if (!origin) return null;
  return origin.replace(/^http/, "ws");
}

/** The Content-Security-Policy value. */
export function contentSecurityPolicy({ isDev, supabaseUrl, https }: SecurityHeaderOptions): string {
  const supabase = originOf(supabaseUrl);
  const connect = ["'self'", supabase, websocketOriginOf(supabase), isDev ? "ws:" : null].filter(Boolean);
  const images = ["'self'", "blob:", "data:", supabase].filter(Boolean);
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", ["'self'", "'unsafe-inline'", ...(isDev ? ["'unsafe-eval'"] : [])]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", images as string[]],
    ["font-src", ["'self'"]],
    ["connect-src", connect as string[]],
    ["media-src", ["'self'"]],
    ["worker-src", ["'self'", "blob:"]],
    ["manifest-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-src", ["'none'"]],
    ["frame-ancestors", ["'none'"]],
  ];
  const policy = directives.map(([name, values]) => `${name} ${values.join(" ")}`);
  if (https) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}

/** Camera, microphone, location and the rest are off. */
export const PERMISSIONS_POLICY = [
  "camera=()",
  "microphone=()",
  "geolocation=()",
  "payment=()",
  "usb=()",
  "serial=()",
  "midi=()",
  "magnetometer=()",
  "gyroscope=()",
  "accelerometer=()",
  "display-capture=()",
  "browsing-topics=()",
].join(", ");

export function securityHeaders(options: SecurityHeaderOptions): Header[] {
  const headers: Header[] = [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(options) },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
  if (options.https) {
    // two years; no preload (that is a one-way decision for the domain owner)
    headers.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" });
  }
  return headers;
}

/** Options from the build environment (next.config.ts). */
export function headerOptionsFromEnv(env: Record<string, string | undefined>): SecurityHeaderOptions {
  const site = env.NEXT_PUBLIC_SITE_URL ?? "";
  const supabase = parseSupabasePublicEnv(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  return {
    isDev: env.NODE_ENV === "development",
    // placeholders don't open the policy to anything
    supabaseUrl: supabase?.url ?? null,
    // Vercel sets VERCEL=1 at build time; a site URL on https counts too.
    https: env.NODE_ENV !== "development" && (env.VERCEL === "1" || site.startsWith("https://")),
  };
}
