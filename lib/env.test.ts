import { afterEach, describe, expect, it, vi } from "vitest";
import { getSiteUrl, getSupabasePublicEnv, isBackendConfigured, isPlaceholder } from "./env";

afterEach(() => {
  vi.unstubAllEnvs();
});

function stub(url: string | undefined, key: string | undefined) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", key);
}

describe("isBackendConfigured (fail soft, plan §10)", () => {
  it("is false when the variables are missing", () => {
    stub(undefined, undefined);
    expect(isBackendConfigured()).toBe(false);
  });

  it("is false when the variables are blank", () => {
    stub("", "");
    expect(isBackendConfigured()).toBe(false);
  });

  it("is false with the placeholder values used for builds", () => {
    stub("http://127.0.0.1:54321", "placeholder-publishable-key");
    expect(isBackendConfigured()).toBe(false);
  });

  it("is false when the URL isn't an http(s) URL", () => {
    stub("not a url", "sb_publishable_abc123");
    expect(isBackendConfigured()).toBe(false);
    stub("javascript:alert(1)", "sb_publishable_abc123");
    expect(isBackendConfigured()).toBe(false);
  });

  it("is true with a real-looking URL and key", () => {
    stub("https://abcdefgh.supabase.co", "sb_publishable_abc123");
    expect(isBackendConfigured()).toBe(true);
    expect(getSupabasePublicEnv()).toEqual({
      url: "https://abcdefgh.supabase.co",
      publishableKey: "sb_publishable_abc123",
    });
  });
});

describe("isPlaceholder", () => {
  it.each([undefined, null, "", "  ", "placeholder", "PLACEHOLDER-key", "your-project-url", "<paste here>"])(
    "treats %j as a placeholder",
    (value) => {
      expect(isPlaceholder(value)).toBe(true);
    },
  );

  it("accepts a real-looking key", () => {
    expect(isPlaceholder("sb_publishable_abc123")).toBe(false);
  });
});

describe("getSiteUrl", () => {
  it("is null when unset or invalid", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(getSiteUrl()).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "ftp://example.com");
    expect(getSiteUrl()).toBeNull();
  });

  it("returns the origin without a trailing slash", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://can2go.example.com/");
    expect(getSiteUrl()).toBe("https://can2go.example.com");
  });
});
