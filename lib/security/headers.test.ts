import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, headerOptionsFromEnv, originOf, securityHeaders } from "./headers";

const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

describe("security headers (plan §12, D-09)", () => {
  const prod = { isDev: false, supabaseUrl: "https://abcd.supabase.co/", https: true };

  it("allows the Supabase project for images, API calls and the Realtime websocket", () => {
    const csp = contentSecurityPolicy(prod);
    expect(directive(csp, "img-src")).toBe("img-src 'self' blob: data: https://abcd.supabase.co");
    expect(directive(csp, "connect-src")).toBe("connect-src 'self' https://abcd.supabase.co wss://abcd.supabase.co");
    expect(directive(csp, "font-src")).toBe("font-src 'self'");
  });

  it("without a backend allows only ourselves", () => {
    const csp = contentSecurityPolicy({ ...prod, supabaseUrl: null });
    expect(directive(csp, "connect-src")).toBe("connect-src 'self'");
    expect(directive(csp, "img-src")).toBe("img-src 'self' blob: data:");
  });

  it("never allows eval in production, and only in development", () => {
    expect(contentSecurityPolicy(prod)).not.toContain("unsafe-eval");
    expect(directive(contentSecurityPolicy({ ...prod, isDev: true, https: false }), "script-src")).toContain("'unsafe-eval'");
  });

  it("forbids framing, plugins and foreign forms", () => {
    const csp = contentSecurityPolicy(prod);
    for (const d of ["frame-ancestors 'none'", "object-src 'none'", "form-action 'self'", "base-uri 'self'", "default-src 'self'"]) {
      expect(csp).toContain(d);
    }
  });

  it("adds HSTS and upgrade-insecure-requests only on https", () => {
    const keys = (h: { key: string }[]) => h.map((x) => x.key);
    expect(keys(securityHeaders(prod))).toContain("Strict-Transport-Security");
    expect(keys(securityHeaders({ ...prod, https: false }))).not.toContain("Strict-Transport-Security");
    expect(contentSecurityPolicy({ ...prod, https: false })).not.toContain("upgrade-insecure-requests");
  });

  it("sets the other headers", () => {
    const h = Object.fromEntries(securityHeaders(prod).map((x) => [x.key, x.value]));
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["Permissions-Policy"]).toContain("camera=()");
  });

  it("ignores a missing or odd Supabase URL", () => {
    expect(originOf(undefined)).toBeNull();
    expect(originOf("javascript:alert(1)")).toBeNull();
    expect(originOf("not a url")).toBeNull();
    expect(directive(contentSecurityPolicy({ ...prod, supabaseUrl: "x; script-src *" }), "img-src")).toBe("img-src 'self' blob: data:");
  });

  it("reads the build environment, ignoring placeholder values", () => {
    expect(
      headerOptionsFromEnv({
        NODE_ENV: "production",
        VERCEL: "1",
        NEXT_PUBLIC_SUPABASE_URL: "https://a.supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abc",
      }),
    ).toEqual({ isDev: false, supabaseUrl: "https://a.supabase.co", https: true });
    expect(
      headerOptionsFromEnv({
        NODE_ENV: "production",
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "placeholder-publishable-key",
      }).supabaseUrl,
    ).toBeNull();
    expect(headerOptionsFromEnv({ NODE_ENV: "production" }).https).toBe(false);
    expect(headerOptionsFromEnv({ NODE_ENV: "production", NEXT_PUBLIC_SITE_URL: "https://can2go.example.com" }).https).toBe(true);
    expect(headerOptionsFromEnv({ NODE_ENV: "development", VERCEL: "1" })).toMatchObject({ isDev: true, https: false });
  });
});
