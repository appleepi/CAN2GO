import { describe, expect, it } from "vitest";
import { authLinkOrigin, DEV_ORIGIN } from "./site-origin";

describe("authLinkOrigin", () => {
  it("uses the configured site URL", () => {
    expect(authLinkOrigin("https://can2go.example.com", "production")).toBe("https://can2go.example.com");
  });
  it("refuses in production without one (no links from the Host header)", () => {
    expect(authLinkOrigin(null, "production")).toBeNull();
  });
  it("falls back to localhost in development", () => {
    expect(authLinkOrigin(null, "development")).toBe(DEV_ORIGIN);
  });
});
