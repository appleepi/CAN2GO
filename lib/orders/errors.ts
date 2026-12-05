/**
 * What went wrong with an order, from the stable keys place_order() and
 * cancel_my_order() raise (supabase/migrations/20261127140000_orders.sql), in
 * the words of §5.3. Some keys carry details after a colon:
 *   DISH_UNAVAILABLE:<dish id>
 *   NOT_ENOUGH_SERVINGS:<dish id>:<servings left>
 *   TOO_MANY_ACTIVE_ORDERS:<max>, TOO_MANY_LINES:<max>, INVALID_QUANTITY:<max>
 *   DUPLICATE_DISH:<dish id>
 *   NOT_ENOUGH_CREDIT:<available>                      (Phase 5)
 * Raw database errors are never shown.
 */
import { notEnoughCreditText } from "@/lib/credit/words";
import { errorKey, friendlyDbError, GENERIC_ERROR } from "@/lib/errors";
import { formatPeso } from "@/lib/money";

type ErrorLike = { code?: string | null; message?: string | null } | null | undefined;

export type OrderFailure = {
  key: string | null;
  /** the dish the error is about (sold out, not enough servings, duplicate) */
  dishId?: string;
  /** NOT_ENOUGH_SERVINGS: how many are left */
  servingsLeft?: number;
  /** the limit from settings */
  max?: number;
  /** NOT_ENOUGH_CREDIT: the available credit, "120.00" */
  available?: string;
  /** the raw error, for the generic fallback */
  error?: ErrorLike;
};

const AMOUNT = /^\d+\.\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseOrderError(error: ErrorLike): OrderFailure {
  const key = errorKey(error);
  const parts = (error?.message ?? "").split(":").map((p) => p.trim());
  const failure: OrderFailure = { key, error };
  if (key === "DISH_UNAVAILABLE" || key === "NOT_ENOUGH_SERVINGS" || key === "DUPLICATE_DISH") {
    if (UUID.test(parts[1] ?? "")) failure.dishId = parts[1].toLowerCase();
    if (key === "NOT_ENOUGH_SERVINGS" && /^\d+$/.test(parts[2] ?? "")) failure.servingsLeft = Number(parts[2]);
  }
  if ((key === "TOO_MANY_ACTIVE_ORDERS" || key === "TOO_MANY_LINES" || key === "INVALID_QUANTITY") && /^\d+$/.test(parts[1] ?? "")) {
    failure.max = Number(parts[1]);
  }
  if (key === "NOT_ENOUGH_CREDIT" && AMOUNT.test(parts[1] ?? "")) failure.available = parts[1];
  return failure;
}

const FIXED: Record<string, string> = {
  ORDERING_CLOSED: "The canteen is closed, so it isn't taking online orders right now.",
  ORDERING_PAUSED: "Online ordering is paused right now. Try again in a little while.",
  INVALID_PICKUP_TIME: "That pickup time isn't available any more. Pick another time.",
  EMPTY_ORDER: "Your order is empty. Add a dish first.",
  NOT_A_CUSTOMER: "This account can't place orders online. Please order at the counter.",
  NOT_SIGNED_IN: "Your session has ended. Sign in again.",
  LINE_NOTE_TOO_LONG: "Keep each dish note to 100 characters.",
  ORDER_NOTE_TOO_LONG: "Keep the order note to 200 characters.",
  CREDIT_NOT_AVAILABLE: "Your account can't be charged right now. Choose Pay at the counter.",
  ORDER_NOT_FOUND: "That order doesn't exist.",
  ORDER_NOT_CANCELLABLE: "The kitchen has already started this order, so it can't be cancelled here. Please ask at the counter.",
  ORDER_SETTLED: "This order is already paid, so it can't be cancelled here. Please ask at the counter.",
  DUPLICATE_DISH: "Something in your order didn't look right. Reload the page and try again.",
  INVALID_LINE: "Something in your order didn't look right. Reload the page and try again.",
  INVALID_REQUEST: "Something went wrong. Reload the page and try again.",
};

/** The message for a failure. `dishName` looks up a dish's name (from the cart). */
export function orderErrorMessage(failure: OrderFailure, dishName: (id: string) => string | undefined = () => undefined): string {
  const name = failure.dishId ? dishName(failure.dishId) : undefined;
  switch (failure.key) {
    case "DISH_UNAVAILABLE":
      return `${name ?? "One of the dishes"} just sold out. We took it out of your order.`;
    case "NOT_ENOUGH_SERVINGS": {
      const left = failure.servingsLeft ?? 0;
      return `Only ${left} ${name ? `${name} ` : ""}left. We changed your order to ${left}.`;
    }
    case "TOO_MANY_ACTIVE_ORDERS":
      return `You already have ${failure.max ?? "the most"} orders in progress. Pick one up first.`;
    case "TOO_MANY_LINES":
      return `An order can have up to ${failure.max ?? 15} different dishes. Remove one to place the order.`;
    case "INVALID_QUANTITY":
      return `You can order 1 to ${failure.max ?? 10} of each dish.`;
    case "NOT_ENOUGH_CREDIT":
      return failure.available
        ? `${notEnoughCreditText(failure.available)}. Choose Pay at the counter, or remove something.`
        : "There isn't enough credit on your account. Choose Pay at the counter.";
  }
  if (failure.key && FIXED[failure.key]) return FIXED[failure.key];
  return failure.error ? friendlyDbError(failure.error) : GENERIC_ERROR;
}

// Staff: the board, the order page and payments (Phase 4) ---------------------------------------

const STAFF_FIXED: Record<string, string> = {
  STAFF_ONLY: "Sign in with a staff account to do that.",
  NOT_SIGNED_IN: "Your session has ended. Sign in again.",
  ORDER_NOT_FOUND: "That order doesn't exist any more. Reload the page.",
  INVALID_STATUS_CHANGE: "That step isn't possible for this order. Reload the page.",
  NOT_SETTLED: "Record the payment first: an order is handed over only when it is paid.",
  ORDER_SETTLED: "This order is paid, so it can't be cancelled. The payment has to be voided first.",
  ORDER_NOT_CANCELLABLE: "This order is already finished, so it can't be cancelled.",
  ORDER_CANCELLED: "This order was cancelled, so it can't be paid.",
  ALREADY_SETTLED: "This order was already paid. The latest status is shown now.",
  CANCEL_REASON_REQUIRED: "Choose why the order is cancelled.",
  CANCEL_NOTE_REQUIRED: "Write a short note for Other.",
  CANCEL_NOTE_TOO_LONG: "Keep the note to 200 characters.",
  INVALID_PAYMENT_METHOD: "Choose how the customer paid.",
  REFERENCE_REQUIRED: "Enter the reference number from the customer's receipt.",
  REFERENCE_TOO_LONG: "Keep the reference number to 60 characters.",
  CASH_RECEIVED_REQUIRED: "Enter the amount the customer handed over.",
  CASH_RECEIVED_TOO_LOW: "The cash received is less than the total.",
  INVALID_CASH_RECEIVED: "Enter the cash received in pesos, like 200 or 150.50.",
  PAYMENT_NOTE_TOO_LONG: "Keep the note to 200 characters.",
  // credit accounts and voids (Phase 5)
  ADMIN_ONLY: "Only the owner (admin) can do that.",
  CREDIT_NOT_AVAILABLE: "This customer has no credit account. Choose another way to pay.",
  ACCOUNT_SUSPENDED: "This customer's credit account is suspended, so it can't be charged.",
  INVALID_AMOUNT: "Enter an amount in pesos, like 200 or 150.50.",
  INVALID_CREDIT_LIMIT: "Enter a limit from ₱0.00 to ₱99,999.99.",
  INVALID_CREDIT_STATUS: "Choose Active or Suspended.",
  NO_CREDIT_ACCOUNT: "Set up the credit account first (limit and status).",
  ADJUSTMENT_NOTE_REQUIRED: "Write a short note saying why.",
  CUSTOMER_NOT_FOUND: "That customer no longer exists. Reload the page.",
  CUSTOMER_ANONYMIZED: "This customer's record was deleted (anonymized).",
  ALREADY_ANONYMIZED: "This customer's record was already deleted (anonymized).",
  CUSTOMER_HAS_ORDERS: "This customer has an order in progress. Finish or cancel it first.",
  CUSTOMER_IS_STAFF: "This is a staff or admin account. Make it a customer on the Users page first.",
  VOID_REASON_REQUIRED: "Write why the entry is voided.",
  VOID_REASON_TOO_LONG: "Keep the reason to 200 characters.",
  ALREADY_VOIDED: "This entry was already voided. The page has been refreshed.",
  VOID_NOT_YOURS: "You can void only entries you recorded. Ask the owner (admin).",
  VOID_TOO_LATE: "Staff can void their own entries on the same day only. Ask the owner (admin).",
  PAYMENT_NOT_FOUND: "That entry doesn't exist any more. Reload the page.",
};

/** Keys with an amount after the colon: the message names it. */
const STAFF_WITH_AMOUNT: Record<string, (amount: string) => string> = {
  NOT_ENOUGH_CREDIT: (a) => `Only ${a} is available on this customer's account.`,
  CREDIT_PAYMENT_TOO_LARGE: (a) => `That's more than the balance of ${a}.`,
  ADJUSTMENT_TOO_LARGE: (a) => `The balance is ${a}; an adjustment can't take it below zero.`,
  CREDIT_BALANCE_NOT_ZERO: (a) => `This customer still owes ${a}. The balance must be ₱0.00 first.`,
};

/**
 * The message for a staff action that failed. A stale status (someone else
 * moved the order first) reads "This order was updated. The board has been
 * refreshed." on the board (§5.5) and "...the page..." on the order page.
 */
export function staffErrorMessage(error: ErrorLike, where: "board" | "page" = "board"): string {
  const key = errorKey(error);
  if (key === "STALE_STATUS") return `This order was updated. The ${where} has been refreshed.`;
  if (key && STAFF_WITH_AMOUNT[key]) {
    const amount = (error?.message ?? "").split(":")[1]?.trim() ?? "";
    if (/^-?\d+\.\d{2}$/.test(amount)) return STAFF_WITH_AMOUNT[key](formatPeso(amount));
  }
  if (key === "AMOUNT_NOT_TOTAL") {
    const total = (error?.message ?? "").split(":")[1]?.trim();
    return /^\d+(\.\d{2})?$/.test(total ?? "") ? `The amount must be the order total, ${formatPeso(total as string)}.` : "The amount must be the order total.";
  }
  if (key && STAFF_FIXED[key]) return STAFF_FIXED[key];
  return error ? friendlyDbError(error) : GENERIC_ERROR;
}

/** Keys after which the board (or the page) reloads the order, because what it shows is out of date. */
export function isStaleError(error: ErrorLike): boolean {
  const key = errorKey(error);
  return (
    key === "STALE_STATUS" ||
    key === "ALREADY_SETTLED" ||
    key === "ORDER_NOT_FOUND" ||
    key === "INVALID_STATUS_CHANGE" ||
    key === "ALREADY_VOIDED" ||
    key === "PAYMENT_NOT_FOUND"
  );
}
