/** The pure parts of `npm run make-admin` (scripts/make-admin-lib.mjs). It can't run here without a Supabase project. */
import { describe, expect, it } from "vitest";
import { findUserByEmail, isPlaceholder, parseEmail, readConfig } from "../../scripts/make-admin-lib.mjs";

describe("make-admin: command line and env", () => {
  it("takes one email and lower-cases it", () => {
    expect(parseEmail([" Owner@Example.com "])).toBe("owner@example.com");
    expect(parseEmail([])).toBeNull();
    expect(parseEmail(["owner"])).toBeNull();
    expect(parseEmail(["owner@example"])).toBeNull();
  });

  it("needs a real URL and secret key", () => {
    expect(readConfig({ NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co", SUPABASE_SECRET_KEY: "sb_secret_x" })).toEqual({
      url: "https://abc.supabase.co",
      secretKey: "sb_secret_x",
    });
    expect(readConfig({ NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co" })).toBeNull();
    expect(readConfig({ NEXT_PUBLIC_SUPABASE_URL: "not a url", SUPABASE_SECRET_KEY: "sb_secret_x" })).toBeNull();
    expect(readConfig({ NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co", SUPABASE_SECRET_KEY: "placeholder-secret" })).toBeNull();
    expect(isPlaceholder("<your key>")).toBe(true);
  });
});

describe("make-admin: finding the account", () => {
  const user = (n: number) => ({ id: `id-${n}`, email: `user${n}@example.com` });

  it("pages through the user list until it finds the email (any case)", async () => {
    const pages: Record<number, ReturnType<typeof user>[]> = { 1: [user(1), user(2)], 2: [{ id: "id-3", email: "OWNER@example.com" }] };
    const asked: number[] = [];
    const found = await findUserByEmail(async (page) => {
      asked.push(page);
      return { users: pages[page] ?? [], error: null };
    }, "owner@example.com", 2);
    expect(found?.id).toBe("id-3");
    expect(asked).toEqual([1, 2]);
  });

  it("stops at a short page and returns null", async () => {
    const found = await findUserByEmail(async () => ({ users: [user(1)], error: null }), "owner@example.com", 2);
    expect(found).toBeNull();
  });

  it("reports a listing error", async () => {
    await expect(findUserByEmail(async () => ({ users: [], error: { message: "bad key" } }), "a@example.com")).rejects.toThrow(
      "could not list users: bad key",
    );
  });
});
