import { describe, expect, it } from "vitest";
import {
  availabilitySchema,
  categorySchema,
  categorySlug,
  dishSchema,
  menuSearch,
  pauseSchema,
  priceField,
  servingsField,
  settingsSchema,
} from "./menu";

const UUID = "00000000-0000-4000-8000-000000000001";

describe("priceField (₱0.01 to ₱9,999.99)", () => {
  it.each([
    ["75", "75.00"],
    ["75.5", "75.50"],
    ["75.50", "75.50"],
    ["₱1,234.00", "1234.00"],
    [" 0.01 ", "0.01"],
    ["9999.99", "9999.99"],
    ["007", "7.00"],
  ])("%j -> %j", (input, out) => {
    expect(priceField.parse(input)).toBe(out);
  });
  it.each(["", "0", "0.00", "-5", "10000", "12.345", "1e2", "abc", "75.", ".5"])("refuses %j", (input) => {
    expect(priceField.safeParse(input).success).toBe(false);
  });
});

describe("servingsField (blank = not counted)", () => {
  it("reads blank as null and numbers from 0 to 9,999", () => {
    expect(servingsField.parse("")).toBeNull();
    expect(servingsField.parse(undefined)).toBeNull();
    expect(servingsField.parse(" 0 ")).toBe(0);
    expect(servingsField.parse("9999")).toBe(9999);
  });
  it.each(["-1", "10000", "2.5", "five"])("refuses %j", (v) => {
    expect(servingsField.safeParse(v).success).toBe(false);
  });
  it("is part of the availability form", () => {
    expect(availabilitySchema.parse({ dishId: UUID, available: "false", servings: "" })).toEqual({ dishId: UUID, available: false, servings: null });
    expect(availabilitySchema.safeParse({ dishId: "x", available: "true" }).success).toBe(false);
  });
});

describe("dishSchema", () => {
  const base = { categoryId: UUID, name: " Turon ", description: "", price: "15", sortOrder: "" };
  it("trims, defaults and reads the checkboxes", () => {
    expect(dishSchema.parse({ ...base, active: "on" })).toEqual({
      id: null,
      categoryId: UUID,
      name: "Turon",
      description: null,
      price: "15.00",
      photoPath: null,
      thumbPath: null,
      featured: false,
      active: true,
      sortOrder: 0,
    });
  });
  it("needs a category, a name of up to 60 characters and a description of up to 160", () => {
    expect(dishSchema.safeParse({ ...base, categoryId: "" }).success).toBe(false);
    expect(dishSchema.safeParse({ ...base, name: "  " }).success).toBe(false);
    expect(dishSchema.safeParse({ ...base, name: "x".repeat(61) }).success).toBe(false);
    expect(dishSchema.safeParse({ ...base, description: "x".repeat(161) }).success).toBe(false);
    expect(dishSchema.safeParse({ ...base, sortOrder: "10000" }).success).toBe(false);
  });
  it("accepts a photo only as a matching pair of storage paths", () => {
    const photoPath = `dishes/${UUID}.webp`;
    const thumbPath = `dishes/${UUID}-thumb.webp`;
    expect(dishSchema.safeParse({ ...base, photoPath, thumbPath }).success).toBe(true);
    expect(dishSchema.safeParse({ ...base, photoPath }).success).toBe(false);
    expect(dishSchema.safeParse({ ...base, photoPath: "dishes/../x.webp", thumbPath: "dishes/../x-thumb.webp" }).success).toBe(false);
    expect(dishSchema.safeParse({ ...base, photoPath, thumbPath: `dishes/${UUID.replace("1", "2")}-thumb.webp` }).success).toBe(false);
  });
});

describe("categorySchema", () => {
  it("needs a name and a known glyph", () => {
    expect(categorySchema.parse({ name: "Merienda", icon: "snacks", sortOrder: "45", active: "on" })).toEqual({
      id: null,
      name: "Merienda",
      icon: "snacks",
      sortOrder: 45,
      active: true,
    });
    expect(categorySchema.safeParse({ name: "Merienda", icon: "pizza" }).success).toBe(false);
    expect(categorySchema.safeParse({ name: "!!!", icon: "snacks" }).success).toBe(false);
  });
});

describe("settingsSchema (§5.9)", () => {
  const demo = {
    canteenName: "BBC Cafeteria – CSU Main",
    pickupCounter: "Pickup counter",
    day1: "on",
    day2: "on",
    day3: "on",
    day4: "on",
    day5: "on",
    day6: "on",
    openTime: "07:00",
    closeTime: "17:00",
    maxActiveOrders: "3",
    maxLinesPerOrder: "15",
    maxQtyPerDish: "10",
    pickupSlotMinutes: "15",
    minLeadMinutes: "15",
    lowStockThreshold: "5",
    defaultCreditLimit: "0",
    privacyContact: "the canteen operator",
  };
  it("reads the DEMO values, with the ticked days as ISO weekdays", () => {
    const s = settingsSchema.parse(demo);
    expect(s.openDays).toEqual([1, 2, 3, 4, 5, 6]);
    expect(s).toMatchObject({ maxActiveOrders: 3, pickupSlotMinutes: 15, defaultCreditLimit: "0.00" });
    expect(settingsSchema.parse({ ...demo, day7: "on", day1: undefined }).openDays).toEqual([2, 3, 4, 5, 6, 7]);
  });
  it("refuses closing before opening and values out of range", () => {
    expect(settingsSchema.safeParse({ ...demo, closeTime: "07:00" }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...demo, openTime: "7am" }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...demo, maxLinesPerOrder: "0" }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...demo, pickupSlotMinutes: "7" }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...demo, defaultCreditLimit: "-1" }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...demo, canteenName: " " }).success).toBe(false);
  });
});

describe("pauseSchema, menuSearch and categorySlug", () => {
  it("reads the pause form", () => {
    expect(pauseSchema.parse({ paused: "true", message: "  Back at 1:00 PM. " })).toEqual({ paused: true, message: "Back at 1:00 PM." });
    expect(pauseSchema.parse({ paused: "false" })).toEqual({ paused: false, message: null });
    expect(pauseSchema.safeParse({ paused: "true", message: "x".repeat(121) }).success).toBe(false);
  });
  it("cleans the menu's URL parameters", () => {
    expect(menuSearch("  adobo ")).toBe("adobo");
    expect(menuSearch(["a", "b"])).toBe("");
    expect(menuSearch("x".repeat(80))).toHaveLength(60);
    expect(categorySlug("rice-meals")).toBe("rice-meals");
    expect(categorySlug("Rice Meals")).toBe("");
    expect(categorySlug("../x")).toBe("");
    expect(categorySlug(undefined)).toBe("");
  });
});
