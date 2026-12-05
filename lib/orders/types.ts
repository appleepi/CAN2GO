/**
 * Plain data shapes for orders (§5.3, §5.4, §9). lib/data/orders.ts makes
 * them from my_orders() rows; the components take them as props, so /dev/ui
 * can feed them fixtures. Money stays a numeric(10,2) string ("110.00").
 */
import type { CancelReason, OrderStatus } from "./status";

export type OrderLine = {
  id: string;
  dishId: string;
  /** the name and price copied when the order was placed */
  name: string;
  unitPrice: string;
  quantity: number;
  lineTotal: string;
  note: string | null;
};

export type PaymentPreference = "counter" | "credit";

/** public.payment_method (D-12). The money methods are the first five. */
export type PaymentMethod = "cash" | "gcash" | "maya" | "bank" | "other" | "credit" | "adjustment";

/** order_payment_status() (§8.3): unpaid, paid (with the method) or charged to the account (Phase 5). */
export type PaymentState = { status: "unpaid" | "paid" | "charged"; method: PaymentMethod | null };

export const UNPAID: PaymentState = { status: "unpaid", method: null };

/** One of the customer's own orders (my_orders()). Times are ISO instants. */
export type MyOrder = {
  id: string;
  code: string;
  /** the canteen day, "2026-12-01" */
  orderDay: string;
  pickupNo: number;
  status: OrderStatus;
  /** null = as soon as possible */
  pickupAt: string | null;
  paymentPreference: PaymentPreference;
  note: string | null;
  total: string;
  placedAt: string;
  acceptedAt: string | null;
  readyAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelReason: CancelReason | null;
  cancelNote: string | null;
  /** changes with every update; the live reducer uses it to drop stale events */
  updatedAt: string;
  /** from order_payment_status() */
  payment: PaymentState;
  lines: OrderLine[];
};

/** The columns of an orders row as a Realtime event carries them (no lines, no payment). */
export type OrderPatch = Omit<MyOrder, "lines" | "payment">;

/** One order on the staff board and in /staff/orders (staff_orders()). */
export type StaffOrder = MyOrder & {
  customerId: string;
  customerName: string;
};

/** One ledger entry on /staff/orders/[code] (§5.7). Money as numeric strings. */
export type PaymentEntry = {
  id: string;
  kind: "order_payment" | "credit_charge" | "credit_payment" | "credit_adjustment";
  method: PaymentMethod;
  referenceNo: string | null;
  amount: string;
  cashReceived: string | null;
  changeDue: string | null;
  recordedByName: string | null;
  recordedAt: string;
  note: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  /** may the signed-in staff member void it (own entry, same day; admins any)? */
  canVoid: boolean;
};

/** /staff/orders/[code] (staff_order_detail()). */
export type StaffOrderDetail = StaffOrder & {
  acceptedByName: string | null;
  completedByName: string | null;
  cancelledByName: string | null;
  /** the customer cancelled it themselves (Cancel order on their order page) */
  cancelledByCustomer: boolean;
  payments: PaymentEntry[];
};

/** One order on the staff customer page (§5.1). */
export type CustomerOrderRow = {
  code: string;
  orderDay: string;
  pickupNo: number;
  status: OrderStatus;
  total: string;
  placedAt: string;
};

/** In progress = Placed, Preparing or Ready (counts toward the limit, §5.3). */
export function isInProgress(status: OrderStatus): boolean {
  return status === "pending" || status === "processing" || status === "ready";
}
