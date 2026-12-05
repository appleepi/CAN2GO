import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import { BRAND, FALLBACK_CANTEEN } from "./brand";
import { tokenHex } from "./design/tokens";

describe("the BBC Cafe brand (D-108)", () => {
  it("names the cafe for customers and keeps CAN2GO as the system", () => {
    expect(BRAND.name).toBe("BBC Cafe");
    expect(BRAND.business).toBe("BBC Cafeteria – CSU Main");
    expect(BRAND.system).toBe("CAN2GO");
    expect(FALLBACK_CANTEEN.canteenName).toBe(BRAND.business);
  });

  it("the manifest uses the cafe's name, the cream and ink tokens and its icons", () => {
    const m = manifest();
    expect(m.short_name).toBe("BBC Cafe");
    expect(m.background_color).toBe(tokenHex("canvas"));
    expect(m.theme_color).toBe(tokenHex("ink"));
    for (const icon of m.icons ?? []) {
      expect(existsSync(path.join(process.cwd(), "public", icon.src))).toBe(true);
    }
  });

  it("ships the logo files the components use", () => {
    for (const file of ["bbc-wordmark.webp", "bbc-wordmark-on-ink.webp", "bbc-lockup.webp", "bbc-lockup-on-ink.webp"]) {
      expect(existsSync(path.join(process.cwd(), "public", "brand", file)), file).toBe(true);
    }
    expect(existsSync(path.join(process.cwd(), "brand", "bbc", "bbc-logo.jpg"))).toBe(true);
  });
});
