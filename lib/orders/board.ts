/**
 * The order board's logic (§5.5), without React so it can be unit-tested:
 * which column an order is in, the order within a column, the card's words
 * (name, age, primary button) and the live reducer that merges Realtime
 * events and polls (§8.4), built on the order page's isNewer() rule.
 */
import { isNewer } from "./live";
import type { OrderStatus } from "./status";
import type { OrderPatch, StaffOrder } from "./types";

export type BoardColumn = "new" | "preparing" | "ready" | "done";

export const BOARD_COLUMNS: { id: BoardColumn; title: string }[] = [
  { id: "new", title: "New" },
  { id: "preparing", title: "Preparing" },
  { id: "ready", title: "Ready" },
  { id: "done", title: "Done today" },
];

export function columnOf(status: OrderStatus): BoardColumn {
  switch (status) {
    case "pending":
      return "new";
    case "processing":
      return "preparing";
    case "ready":
      return "ready";
    default:
      return "done";
  }
}

/** Sorted by pickup time; As soon as possible counts as the time it was placed (§5.5). */
export function pickupKey(order: Pick<StaffOrder, "pickupAt" | "placedAt">): number {
  return Date.parse(order.pickupAt ?? order.placedAt);
}

/** The board's columns: New / Preparing / Ready by pickup time, Done today newest first. */
export function groupBoard(orders: StaffOrder[]): Record<BoardColumn, StaffOrder[]> {
  const groups: Record<BoardColumn, StaffOrder[]> = { new: [], preparing: [], ready: [], done: [] };
  for (const o of orders) groups[columnOf(o.status)].push(o);
  for (const id of ["new", "preparing", "ready"] as const) {
    groups[id].sort((a, b) => pickupKey(a) - pickupKey(b) || a.pickupNo - b.pickupNo);
  }
  const finished = (o: StaffOrder) => Date.parse(o.completedAt ?? o.cancelledAt ?? o.updatedAt);
  groups.done.sort((a, b) => finished(b) - finished(a));
  return groups;
}

/** The one primary button of a card (§5.5). Hand over opens the payment step when unpaid. */
export function primaryAction(status: OrderStatus): { label: string; next: "processing" | "ready" | "completed" } | null {
  switch (status) {
    case "pending":
      return { label: "Start preparing", next: "processing" };
    case "processing":
      return { label: "Mark ready", next: "ready" };
    case "ready":
      return { label: "Hand over", next: "completed" };
    default:
      return null;
  }
}

// Surname particles kept with the last name: "Jun Dela Cruz" -> "Jun D."
const PARTICLES = new Set(["de", "del", "dela", "delos", "di", "san", "santa", "sta.", "sto.", "van", "von"]);

/** The customer on a card: first name and last initial ("Ana R."), never the full name (§5.5). */
export function shortName(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "Customer";
  if (words.length === 1) return words[0];
  const surnameStart = words.length > 2 && PARTICLES.has(words[words.length - 2].toLowerCase()) ? words.length - 2 : words.length - 1;
  return `${words[0]} ${words[surnameStart][0].toUpperCase()}.`;
}

/** How long ago the order was placed, for the card: "Just now", "8 min", "1 h 5 min". */
export function ageLabel(placedAt: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(placedAt)) / 60_000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** The browser tab while the board is open (§5.5): "(2) New orders". */
export function boardTitle(newCount: number): string {
  return newCount > 0 ? `(${newCount}) New orders | CAN2GO staff` : "Order board | CAN2GO staff";
}

// The live reducer ------------------------------------------------------------------------------

export type BoardAction =
  /** a fresh list from staff_orders(): it decides which orders are on the board */
  | { type: "poll"; orders: StaffOrder[] }
  /** an orders row from Realtime (no lines, customer or payment) */
  | { type: "event"; order: OrderPatch };

/**
 * One reducer for both paths (§8.4):
 *   - a poll replaces the list, except that an order already shown in a NEWER
 *     version (an event that arrived while the poll was on its way) is kept;
 *   - an event updates an order on the board if it is newer, keeping its
 *     lines, customer and payment; an order the board doesn't have yet is
 *     left for the next poll (the hook polls after every event), because an
 *     event carries no lines.
 */
export function boardReducer(state: StaffOrder[], action: BoardAction): StaffOrder[] {
  if (action.type === "poll") {
    const shown = new Map(state.map((o) => [o.id, o]));
    return action.orders.map((incoming) => {
      const current = shown.get(incoming.id);
      return current && isNewer(incoming, current) ? current : incoming;
    });
  }
  const patch = action.order;
  const index = state.findIndex((o) => o.id === patch.id);
  if (index < 0 || !isNewer(state[index], patch)) return state;
  const next = state.slice();
  next[index] = { ...state[index], ...patch };
  return next;
}

/** Ids in `now` that weren't in `before`: the new orders to highlight (and chime for). */
export function arrivedIds(before: StaffOrder[], now: StaffOrder[]): string[] {
  const known = new Set(before.map((o) => o.id));
  return now.filter((o) => !known.has(o.id) && o.status === "pending").map((o) => o.id);
}
