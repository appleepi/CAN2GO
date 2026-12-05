import { describe, expect, it } from "vitest";
import { safeNextPath } from "./next-path";

describe("safeNextPath (no open redirects)", () => {
  it.each([
    ["/staff", "/staff"],
    ["/staff/customers?q=ana", "/staff/customers?q=ana"],
    ["/account#top", "/account#top"],
    ["/", "/"],
    // an encoded backslash stays an ordinary path on this site
    ["/%5Cevil", "/%5Cevil"],
  ])("keeps %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    "https://evil.example.com",
    "//evil.example.com",
    "/\\evil.example.com",
    "javascript:alert(1)",
    "staff",
    "",
    "/ok\nSet-Cookie: x",
    "/ok\u007f",
  ])("rejects %j", (input) => {
    expect(safeNextPath(input, "/fallback")).toBe("/fallback");
  });

  it("uses the fallback for non-strings", () => {
    expect(safeNextPath(null, "/x")).toBe("/x");
    expect(safeNextPath(undefined)).toBe("/");
    expect(safeNextPath(42)).toBe("/");
  });
});
