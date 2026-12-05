/**
 * Report words (plan §11 copy rules): hours, minutes, and the messages for the
 * SQL error keys of the report functions.
 */

/** 7 -> "7 AM", 12 -> "12 PM", 15 -> "3 PM", 0 -> "12 AM". */
export function hourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve} ${h < 12 ? "AM" : "PM"}`;
}

/** "13.8 min"; "No orders" when nothing was measured. */
export function minutesText(value: string | null): string {
  return value === null ? "No orders" : `${value} min`;
}

/** "1 order", "3 orders". */
export function countText(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * The message for a report error key from SQL (the text before any ":").
 * Never shows the raw database error.
 */
export function reportErrorMessage(key: string | undefined): string {
  switch (key) {
    case "INVALID_RANGE":
      return "The start date is after the end date. Pick the dates again.";
    case "RANGE_TOO_LONG":
      return "That's more than a year. Pick a range of up to 366 days.";
    case "STAFF_ONLY":
      return "Only canteen staff can see reports. Sign in with a staff account.";
    default:
      return "The report didn't load. Check your connection, then try again.";
  }
}
