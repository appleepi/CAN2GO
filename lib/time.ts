/**
 * Dates and times as people at the canteen read them (§11): Asia/Manila,
 * "Thu, 26 Nov 2026" and "12:15 PM". The browser only formats; "now" and
 * "today" for business rules come from SQL (canteen_now(), Phase 2).
 */
export const CANTEEN_TIME_ZONE = "Asia/Manila";

const DATE_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: CANTEEN_TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: CANTEEN_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

function toDate(value: Date | string): Date {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) throw new Error(`Not a date: ${String(value)}`);
  return date;
}

/** "Thu, 26 Nov 2026" (Asia/Manila). */
export function formatDate(value: Date | string): string {
  const parts = Object.fromEntries(DATE_PARTS.formatToParts(toDate(value)).map((p) => [p.type, p.value]));
  return `${parts.weekday}, ${parts.day} ${parts.month} ${parts.year}`;
}

/** "12:15 PM" (Asia/Manila). */
export function formatTime(value: Date | string): string {
  return TIME.format(toDate(value)).replace(/ /g, " ");
}

const DAY_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: CANTEEN_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: CANTEEN_TIME_ZONE, weekday: "long" });

/** The Manila calendar day as "2026-11-30". */
export function manilaDay(value: Date | string): string {
  return DAY_KEY.format(toDate(value));
}

/** "Monday" (Asia/Manila). */
export function formatWeekday(value: Date | string): string {
  return WEEKDAY.format(toDate(value));
}

/** Days from `from` to `to`, counted in Manila calendar days (0 = same day). */
export function manilaDaysBetween(from: Date | string, to: Date | string): number {
  const a = Date.parse(`${manilaDay(from)}T00:00:00Z`);
  const b = Date.parse(`${manilaDay(to)}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}
