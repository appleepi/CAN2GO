/**
 * Pickup times for checkout (§5.3): "Later today" in slots (DEMO 15 min) from
 * now + the lead time (DEMO 15 min) until 15 minutes before closing.
 *
 * place_order() checks the same three rules in SQL (on a slot boundary,
 * >= now + lead, <= closing - 15 min), and a DB test feeds this list back to
 * it, so the page never offers a time the server refuses.
 *
 * Slots line up with the clock (12:00, 12:15, ...). Asia/Manila is UTC+8 all
 * year, a whole number of hours, and every allowed slot length (5-60 min)
 * divides an hour, so lining up with UTC instants is the same as lining up
 * with the Manila clock. No time-zone maths needed.
 */

/** The last pickup is this long before closing. */
export const LAST_PICKUP_BEFORE_CLOSE_MIN = 15;

export type SlotInput = {
  /** "now" from canteen_status() (ISO), or the browser's estimate of it */
  now: string | Date;
  /** today's closing time from canteen_status() (ISO) */
  closesAt: string;
  leadMinutes: number;
  slotMinutes: number;
};

const MINUTE = 60_000;

/** Every pickup time that can be chosen now, as ISO instants (empty when none are left). */
export function pickupSlots({ now, closesAt, leadMinutes, slotMinutes }: SlotInput): string[] {
  const nowMs = typeof now === "string" ? Date.parse(now) : now.getTime();
  const closeMs = Date.parse(closesAt);
  if (!Number.isFinite(nowMs) || !Number.isFinite(closeMs) || slotMinutes <= 0 || leadMinutes < 0) return [];

  const step = slotMinutes * MINUTE;
  const earliest = nowMs + leadMinutes * MINUTE;
  const latest = closeMs - LAST_PICKUP_BEFORE_CLOSE_MIN * MINUTE;
  const slots: string[] = [];
  for (let t = Math.ceil(earliest / step) * step; t <= latest; t += step) {
    slots.push(new Date(t).toISOString());
  }
  return slots;
}
