import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { COLOR_PAIRS, COLOR_TOKENS, contrastRatio, tokenHex } from "./tokens";

const css = readFileSync(path.join(process.cwd(), "app", "globals.css"), "utf8");

describe("colour tokens (plan §11)", () => {
  it.each(COLOR_TOKENS)("globals.css defines --color-$name as $hex", ({ name, hex }) => {
    const match = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6});`));
    expect(match?.[1].toUpperCase()).toBe(hex);
  });

  it("globals.css defines no colour outside the table", () => {
    const names = [...css.matchAll(/--color-([a-z-]+):\s*#/g)].map((m) => m[1]);
    const allowed = new Set(COLOR_TOKENS.map((t) => t.name));
    expect(names.filter((n) => !allowed.has(n))).toEqual([]);
  });

  it.each(COLOR_PAIRS)("$label meets $min:1", ({ fg, bg, min }) => {
    expect(contrastRatio(tokenHex(fg), tokenHex(bg))).toBeGreaterThanOrEqual(min);
  });

  it("matches the ratios printed in the §11 table (D-108)", () => {
    const r = (fg: string, bg: string) => Math.round(contrastRatio(tokenHex(fg), tokenHex(bg)) * 100) / 100;
    expect(r("ink", "paper")).toBe(16.09);
    expect(r("ink", "canvas")).toBe(12.91);
    expect(r("muted", "canvas")).toBe(6.04);
    expect(r("muted", "well")).toBe(5.45);
    expect(r("white", "red-deep")).toBe(6.15);
    expect(r("red-deep", "canvas")).toBe(4.81);
    expect(r("red", "ink")).toBe(4.47);
    expect(r("ink", "stub")).toBe(10.8);
    expect(r("white", "leaf")).toBe(6.57);
    expect(r("amber", "amber-tint")).toBe(6.47);
    expect(r("achuete", "achuete-tint")).toBe(5.7);
    expect(r("leaf", "leaf-tint")).toBe(5.48);
    expect(r("muted", "muted-tint")).toBe(5.28);
    expect(r("chili", "chili-tint")).toBe(6.25);
  });

  it("the logo's red is never small text on a light surface", () => {
    // 2.89:1 on the cream, 3.60:1 on paper: below 4.5:1, so text in red uses red-deep.
    expect(contrastRatio(tokenHex("red"), tokenHex("canvas"))).toBeLessThan(4.5);
    expect(contrastRatio(tokenHex("red"), tokenHex("paper"))).toBeLessThan(4.5);
    expect(contrastRatio(tokenHex("red-deep"), tokenHex("canvas"))).toBeGreaterThanOrEqual(4.5);
  });

  it("stub is decoration only on light backgrounds", () => {
    expect(contrastRatio(tokenHex("stub"), tokenHex("paper"))).toBeLessThan(3);
  });
});
