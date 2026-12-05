import { describe, expect, it } from "vitest";
import { errorKey, friendlyDbError, GENERIC_ERROR } from "./errors";

describe("database errors -> friendly messages", () => {
  it("reads the stable key, with or without a detail", () => {
    expect(errorKey({ message: "LAST_ADMIN" })).toBe("LAST_ADMIN");
    expect(errorKey({ message: "DISH_UNAVAILABLE:42" })).toBe("DISH_UNAVAILABLE");
    expect(errorKey({ message: "duplicate key value violates unique constraint" })).toBeNull();
    expect(errorKey(null)).toBeNull();
  });

  it("maps keys first, then SQLSTATEs, else a generic message", () => {
    expect(friendlyDbError({ code: "P0001", message: "LAST_ADMIN" })).toMatch(/last active admin/);
    expect(friendlyDbError({ code: "42501", message: "ADMIN_ONLY" })).toBe("Only the owner (admin) can do that.");
    expect(friendlyDbError({ code: "42501", message: "permission denied for table profiles" })).toBe(
      "You don't have permission to do that.",
    );
    expect(friendlyDbError({ code: "XX000", message: "internal error at line 3" })).toBe(GENERIC_ERROR);
    expect(friendlyDbError(undefined)).toBe(GENERIC_ERROR);
  });

  it("explains a deleted or switched-off account instead of a bare permission error (D-100)", () => {
    expect(friendlyDbError({ code: "42501", message: "ACCOUNT_DELETED" })).toMatch(/deleted at your request/);
    expect(friendlyDbError({ code: "42501", message: "ACCOUNT_INACTIVE" })).toMatch(/switched off/);
  });
});
