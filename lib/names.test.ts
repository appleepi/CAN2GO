import { describe, expect, it } from "vitest";
import { firstName } from "./names";

describe("firstName", () => {
  it("takes the first word", () => {
    expect(firstName("  Ana   Reyes ")).toBe("Ana");
    expect(firstName("Ben")).toBe("Ben");
  });
  it("falls back when there is no name", () => {
    expect(firstName("")).toBe("there");
    expect(firstName(null, "Staff")).toBe("Staff");
  });
});
