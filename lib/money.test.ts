import { describe, expect, it } from "vitest";
import { formatPeso } from "./money";

describe("formatPeso (plan §11: money like ₱1,100.00)", () => {
  it.each([
    ["110.00", "₱110.00"],
    ["1100", "₱1,100.00"],
    [1234.5, "₱1,234.50"],
    ["0", "₱0.00"],
    ["9999.99", "₱9,999.99"],
    [-10, "-₱10.00"],
  ])("%j -> %s", (amount, text) => {
    expect(formatPeso(amount)).toBe(text);
  });

  it("refuses text that isn't a number", () => {
    expect(() => formatPeso("abc")).toThrow();
  });
});
