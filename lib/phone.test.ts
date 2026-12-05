import { describe, expect, it } from "vitest";
import { PH_MOBILE_CASES } from "./phone.cases";
import { formatPhMobile, normalizePhMobile } from "./phone";

describe("normalizePhMobile (stored as +639XXXXXXXXX, §5.1)", () => {
  it.each(PH_MOBILE_CASES)("%j -> %j", (input, expected) => {
    expect(normalizePhMobile(input)).toBe(expected);
  });
});

describe("formatPhMobile", () => {
  it("shows the local spelling", () => {
    expect(formatPhMobile("+639170000001")).toBe("0917 000 0001");
  });
  it("leaves anything else alone", () => {
    expect(formatPhMobile(null)).toBe("");
    expect(formatPhMobile("")).toBe("");
    expect(formatPhMobile("12345")).toBe("12345");
  });
});
