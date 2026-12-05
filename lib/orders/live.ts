/**
 * The order page's live state (§8.4): ONE small reducer merges Realtime
 * events and poll results, so both paths render the same thing.
 *
 * Rules:
 *   - only changes to this order count;
 *   - a change is applied only if it is newer (updated_at) than what is shown,
 *     so an event that arrives late, after a newer one or after a poll that
 *     already had it, is ignored;
 *   - when two changes carry the same updated_at, the one further along the
 *     status machine wins (a tie can't move an order backwards);
 *   - events carry no lines and no payment status, so those already shown are
 *     kept; a poll of the same version still brings a new payment status (a
 *     payment only touches updated_at, so the event came first).
 */
import type { OrderStatus } from "./status";
import type { MyOrder, OrderPatch } from "./types";

export type LiveAction =
  | { type: "event"; order: OrderPatch }
  | { type: "poll"; order: MyOrder | null };

const RANK: Record<OrderStatus, number> = { pending: 0, processing: 1, ready: 2, completed: 3, cancelled: 3 };

/**
 * An ISO time as microseconds since 1970, so changes within the same
 * millisecond still compare correctly. Accepts Postgres' "2026-12-01 03:30:00.123456+00"
 * as well as "2026-12-01T03:30:00.123456+00:00" and "...Z".
 */
export function timeKey(iso: string): number {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}(?::?\d{2})?)?$/.exec(iso.trim());
  if (!m) return Number.NaN;
  const [, date, time, fraction = "", zone = "Z"] = m;
  const offset = zone === "Z" ? "Z" : zone.length === 3 ? `${zone}:00` : zone.includes(":") ? zone : `${zone.slice(0, 3)}:${zone.slice(3)}`;
  const seconds = Date.parse(`${date}T${time}${offset}`);
  return seconds * 1000 + Number(fraction.padEnd(6, "0"));
}

/** Is `incoming` newer than `current`? */
export function isNewer(current: OrderPatch, incoming: OrderPatch): boolean {
  const a = timeKey(current.updatedAt);
  const b = timeKey(incoming.updatedAt);
  if (Number.isNaN(b)) return false;
  if (Number.isNaN(a) || b > a) return true;
  return b === a && RANK[incoming.status] > RANK[current.status];
}

export function liveOrderReducer(state: MyOrder, action: LiveAction): MyOrder {
  if (action.type === "poll") {
    const polled = action.order;
    if (!polled || polled.id !== state.id) return state;
    if (isNewer(state, polled)) return polled;
    // the same version an event already showed: take the payment status, which events don't carry
    const sameVersion = !isNewer(polled, state);
    const { payment } = polled;
    if (sameVersion && (payment.status !== state.payment.status || payment.method !== state.payment.method)) return { ...state, payment };
    return state;
  }
  const incoming = action.order;
  if (incoming.id !== state.id || !isNewer(state, incoming)) return state;
  return { ...state, ...incoming, lines: state.lines, payment: state.payment };
}

/** A Realtime row (snake_case columns of public.orders) as an OrderPatch, or null if it doesn't look like one. */
export function patchFromRow(row: Record<string, unknown>): OrderPatch | null {
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  const money = (v: unknown) => (typeof v === "number" ? v.toFixed(2) : str(v));
  const id = str(row.id);
  const code = str(row.code);
  const status = str(row.status) as OrderStatus | null;
  const updatedAt = str(row.updated_at);
  const placedAt = str(row.placed_at);
  const total = money(row.total);
  if (!id || !code || !status || !(status in RANK) || !updatedAt || !placedAt || !total) return null;
  return {
    id,
    code,
    orderDay: str(row.order_day) ?? "",
    pickupNo: typeof row.pickup_no === "number" ? row.pickup_no : Number(row.pickup_no),
    status,
    pickupAt: str(row.pickup_at),
    paymentPreference: row.payment_preference === "credit" ? "credit" : "counter",
    note: str(row.note),
    total,
    placedAt,
    acceptedAt: str(row.accepted_at),
    readyAt: str(row.ready_at),
    completedAt: str(row.completed_at),
    cancelledAt: str(row.cancelled_at),
    cancelReason: str(row.cancel_reason) as MyOrder["cancelReason"],
    cancelNote: str(row.cancel_note),
    updatedAt,
  };
}
