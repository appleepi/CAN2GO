/**
 * Form schemas for the menu and the settings (§5.2, §5.9). Used by the Server
 * Actions in lib/actions/menu.ts; the SQL functions check every value again.
 */
import { GLYPH_KEYS } from "@/lib/menu/types";
import { z } from "@/lib/zod";

/** An HTML checkbox sends "on" when ticked and nothing otherwise. */
const checkbox = z
  .string()
  .optional()
  .transform((v) => v === "on");

const yesNo = z.enum(["true", "false"]).transform((v) => v === "true");

/** A whole number in a range, typed into a field (blank is refused). */
function wholeNumber(min: number, max: number, message: string) {
  return z
    .string({ error: message })
    .trim()
    .regex(/^\d{1,6}$/, message)
    .transform(Number)
    .pipe(z.number().int().min(min, message).max(max, message));
}

const sortOrder = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : "0"))
  .pipe(wholeNumber(0, 9999, "Use a whole number from 0 to 9,999."));

// Availability (staff) -------------------------------------------------------------

/** Servings left: blank = not counted; otherwise 0 to 9,999. */
export const servingsField = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    if (!/^\d{1,4}$/.test(v)) {
      ctx.addIssue({ code: "custom", message: "Enter servings from 0 to 9,999, or leave it empty." });
      return z.NEVER;
    }
    return Number(v);
  });

export const availabilitySchema = z.object({
  dishId: z.uuid(),
  available: yesNo,
  servings: servingsField,
});

// Dishes (admin) ------------------------------------------------------------------------

/**
 * A price in pesos: "75", "75.5", "75.50", "₱1,234.00". Returned as a string
 * with two decimals ("75.50"); the database stores numeric(10,2).
 */
export const priceField = z
  .string({ error: "Enter the price." })
  .transform((v, ctx) => {
    const clean = v.replace(/[₱,\s]/g, "");
    const message = "Enter a price from ₱0.01 to ₱9,999.99, like 75 or 75.50.";
    if (!/^\d{1,4}(\.\d{1,2})?$/.test(clean) || Number(clean) <= 0) {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    }
    const [pesos, cents = ""] = clean.split(".");
    return `${Number(pesos)}.${cents.padEnd(2, "0")}`;
  });

const PHOTO_PATH = /^dishes\/[0-9a-f-]{36}\.webp$/;

export const dishSchema = z
  .object({
    id: z.union([z.uuid(), z.literal("")]).optional().transform((v) => v || null),
    categoryId: z.uuid({ error: "Choose a category." }),
    name: z.string({ error: "Enter the dish name." }).trim().min(1, "Enter the dish name.").max(60, "Keep the name to 60 characters."),
    description: z
      .string()
      .trim()
      .max(160, "Keep the description to 160 characters.")
      .optional()
      .transform((v) => v || null),
    price: priceField,
    photoPath: z.string().optional().transform((v) => v || null),
    thumbPath: z.string().optional().transform((v) => v || null),
    featured: checkbox,
    active: checkbox,
    sortOrder,
  })
  .refine(
    (v) =>
      (v.photoPath === null && v.thumbPath === null) ||
      (v.photoPath !== null && PHOTO_PATH.test(v.photoPath) && v.thumbPath === v.photoPath.replace(".webp", "-thumb.webp")),
    { message: "The photo didn't upload properly. Choose it again.", path: ["photo"] },
  );

export type DishInput = z.output<typeof dishSchema>;

// Categories (admin) -------------------------------------------------------------------

export const categorySchema = z.object({
  id: z.union([z.uuid(), z.literal("")]).optional().transform((v) => v || null),
  name: z
    .string({ error: "Enter the category name." })
    .trim()
    .min(1, "Enter the category name.")
    .max(40, "Keep the name to 40 characters.")
    .regex(/[A-Za-z0-9]/, "Use letters or numbers in the name."),
  icon: z.enum(GLYPH_KEYS, { error: "Choose a glyph." }),
  sortOrder,
  active: checkbox,
});

// Settings (admin) and the pause (staff + admin) -------------------------------------

export const SLOT_MINUTES = [5, 10, 15, 20, 30, 60] as const;
export const WEEKDAYS = [
  [1, "Monday"],
  [2, "Tuesday"],
  [3, "Wednesday"],
  [4, "Thursday"],
  [5, "Friday"],
  [6, "Saturday"],
  [7, "Sunday"],
] as const;

const time = z.string({ error: "Enter a time." }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time like 07:00.");

const pesos = z
  .string({ error: "Enter an amount." })
  .transform((v, ctx) => {
    const clean = v.replace(/[₱,\s]/g, "");
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(clean)) {
      ctx.addIssue({ code: "custom", message: "Enter an amount from ₱0 to ₱99,999.99." });
      return z.NEVER;
    }
    const [whole, cents = ""] = clean.split(".");
    return `${Number(whole)}.${cents.padEnd(2, "0")}`;
  });

export const settingsSchema = z
  .object({
    canteenName: z.string().trim().min(1, "Enter the canteen's name.").max(80, "Keep it to 80 characters."),
    pickupCounter: z.string().trim().min(1, "Say where customers pick up their orders.").max(120, "Keep it to 120 characters."),
    day1: checkbox,
    day2: checkbox,
    day3: checkbox,
    day4: checkbox,
    day5: checkbox,
    day6: checkbox,
    day7: checkbox,
    openTime: time,
    closeTime: time,
    maxActiveOrders: wholeNumber(1, 20, "Use a whole number from 1 to 20."),
    maxLinesPerOrder: wholeNumber(1, 50, "Use a whole number from 1 to 50."),
    maxQtyPerDish: wholeNumber(1, 50, "Use a whole number from 1 to 50."),
    pickupSlotMinutes: z.enum(SLOT_MINUTES.map(String) as [string, ...string[]], { error: "Choose a slot length." }).transform(Number),
    minLeadMinutes: wholeNumber(0, 180, "Use a whole number of minutes from 0 to 180."),
    lowStockThreshold: wholeNumber(0, 100, "Use a whole number from 0 to 100."),
    defaultCreditLimit: pesos,
    privacyContact: z.string().trim().min(1, "Say who customers contact about their data.").max(200, "Keep it to 200 characters."),
  })
  .refine((v) => v.openTime < v.closeTime, { message: "Closing time must be after opening time.", path: ["closeTime"] })
  .transform(({ day1, day2, day3, day4, day5, day6, day7, ...rest }) => ({
    ...rest,
    openDays: [day1, day2, day3, day4, day5, day6, day7].flatMap((on, i) => (on ? [i + 1] : [])),
  }));

export const pauseSchema = z.object({
  paused: yesNo,
  message: z
    .string()
    .trim()
    .max(120, "Keep the message to 120 characters.")
    .optional()
    .transform((v) => v || null),
});

/** The menu's search box: trimmed, at most 60 characters (menu_list's limit). */
export function menuSearch(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 60) : "";
}

/** A category slug from the URL, or "" when it doesn't look like one. */
export function categorySlug(value: unknown): string {
  return typeof value === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) && value.length <= 50 ? value : "";
}
