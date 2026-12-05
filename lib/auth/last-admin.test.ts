import { describe, expect, it } from "vitest";
import { isLastActiveAdmin } from "./last-admin";

const owner = { id: "a", role: "admin" as const, isActive: true };
const crew = { id: "s", role: "staff" as const, isActive: true };

describe("isLastActiveAdmin", () => {
  it("is true for the only active admin", () => {
    expect(isLastActiveAdmin([owner, crew], "a")).toBe(true);
  });
  it("is false when there is another active admin", () => {
    expect(isLastActiveAdmin([owner, { id: "b", role: "admin", isActive: true }], "a")).toBe(false);
  });
  it("doesn't count inactive admins", () => {
    expect(isLastActiveAdmin([owner, { id: "b", role: "admin", isActive: false }], "a")).toBe(true);
  });
  it("is false for anyone who isn't that admin", () => {
    expect(isLastActiveAdmin([owner, crew], "s")).toBe(false);
  });
});
