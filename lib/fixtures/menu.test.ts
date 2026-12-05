import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FIXTURE_DISHES, SEED_DISHES } from "./menu";

/** The dish rows of supabase/seed.sql: (slug, name, description, price, servings, featured, sort). */
function seedRows() {
  const sql = readFileSync(path.join(__dirname, "../../supabase/seed.sql"), "utf8");
  const row = /\('([a-z-]+)',\s+'((?:[^']|'')+)',\s+'((?:[^']|'')+)',\s+([\d.]+),\s+(null(?:::integer)?|\d+),\s+(true|false),\s+\d+\)/g;
  return [...sql.matchAll(row)].map((m) => [
    m[1],
    m[2].replace(/''/g, "'"),
    m[3].replace(/''/g, "'"),
    m[4],
    m[5].startsWith("null") ? null : Number(m[5]),
    m[6] === "true",
  ]);
}

describe("the /dev/ui menu fixtures mirror supabase/seed.sql", () => {
  it("has the same 32 dishes, prices, servings and featured flags, in the same order", () => {
    const rows = seedRows();
    expect(rows).toHaveLength(32);
    expect(SEED_DISHES).toEqual(rows);
  });

  it("derives the same availability states as the database (threshold 5)", () => {
    const states = Object.fromEntries(FIXTURE_DISHES.filter((d) => d.servingsLeft !== null).map((d) => [d.name, d.availability]));
    expect(states).toEqual({ "Pork sinigang with rice": "low", "Beef caldereta with rice": "sold_out", "Leche flan": "available" });
  });
});
