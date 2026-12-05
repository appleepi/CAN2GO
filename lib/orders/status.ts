/**
 * Order statuses as the database names them (public.order_status, plan §8.2)
 * and the words customers and staff see (§5.4, §11: status = icon + word).
 */

export const ORDER_STATUSES = ["pending", "processing", "ready", "completed", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** The chip word for each status. */
export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Placed",
  processing: "Preparing",
  ready: "Ready",
  completed: "Picked up",
  cancelled: "Cancelled",
};

/** What the ticket tells the customer in each status (§5.4, §5.6). */
export function ticketMessage(status: OrderStatus, pickupNo: string, cancelReason?: string | null): string {
  switch (status) {
    case "pending":
      return "We'll tell you when it's ready.";
    case "processing":
      return "The kitchen has started your order.";
    case "ready":
      return `Ready for pickup. Show #${pickupNo} at the counter.`;
    case "completed":
      return "Thanks for ordering with CAN2GO.";
    case "cancelled":
      return cancelReason ? `Reason: ${cancelReason}.` : "This order was cancelled.";
  }
}

/** Cancel reasons (public.cancel_reason, §5.5) and their words. */
export const CANCEL_REASON_LABEL = {
  customer_request: "Customer asked",
  sold_out: "Sold out",
  not_picked_up: "Not picked up",
  canteen_closing: "Canteen closing",
  other: "Other",
} as const;
export type CancelReason = keyof typeof CANCEL_REASON_LABEL;

/** Pickup numbers show as three digits (#047); they restart every canteen day (§8.1 step 9). */
export function formatPickupNo(n: number): string {
  if (!Number.isInteger(n) || n < 1) throw new Error(`Invalid pickup number: ${n}`);
  return String(n).padStart(3, "0");
}
