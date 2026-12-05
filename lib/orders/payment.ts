/**
 * Order payments in words (§5.4, §5.5, §5.7) and the cash helper's preview.
 *
 * Money is decided in SQL: record_order_payment() checks the amount against
 * the order total and computes the change (payments.change_due). The hand-over
 * dialog only PREVIEWS the change while staff type the cash received, in whole
 * centavos (like the cart's preview total, D-35); the recorded change comes
 * back from the database.
 */
import type { PaymentMethod, PaymentPreference, PaymentState } from "./types";

/** The money methods staff can record for an order (and for a credit payment). */
export const ORDER_PAYMENT_METHODS = ["cash", "gcash", "maya", "bank", "other"] as const;
export type OrderPaymentMethod = (typeof ORDER_PAYMENT_METHODS)[number];

/** The payment step's choices: a money method, or "credit" = Charge to account (§5.7). */
export type SettleMethod = OrderPaymentMethod | "credit";

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: "Cash",
  gcash: "GCash",
  maya: "Maya",
  bank: "Bank transfer",
  other: "Other",
  credit: "Account",
  adjustment: "Adjustment",
};

/** Cash needs no reference number; every other money method does (§5.7). */
export function needsReference(method: SettleMethod): boolean {
  return method !== "cash" && method !== "credit";
}

/** The method inside a sentence: "cash", "GCash", "a bank transfer". */
function methodInText(method: PaymentMethod | null): string {
  switch (method) {
    case "cash":
      return "cash";
    case "bank":
      return "bank transfer";
    case "other":
      return "another method";
    case null:
      return "";
    default:
      return METHOD_LABEL[method];
  }
}

/** The payment line on the customer's order page (§5.4). */
export function customerPaymentText(payment: PaymentState, orderStatus: string, preference: PaymentPreference = "counter"): string {
  if (payment.status === "paid") return payment.method === "cash" ? "Paid in cash." : `Paid by ${methodInText(payment.method)}.`;
  if (payment.status === "charged") return "Charged to your account.";
  if (orderStatus === "cancelled") return "Not paid (cancelled).";
  // Phase 5: the total is held against the account and charged at pickup
  if (preference === "credit" && orderStatus !== "completed") return "Charge to my account. It goes on your account when you pick up.";
  return "Unpaid. Pay at the counter when you pick up.";
}

export type PaymentChip = { tone: "unpaid" | "paid" | "credit"; label: string };

/** The payment chip on staff cards and lists (§5.5): Unpaid, Paid (GCash), Charge to account, Charged. */
export function staffPaymentChip(payment: PaymentState, preference: PaymentPreference): PaymentChip {
  if (payment.status === "paid") return { tone: "paid", label: `Paid (${payment.method === "cash" ? "cash" : METHOD_LABEL[payment.method ?? "other"]})` };
  if (payment.status === "charged") return { tone: "credit", label: "Charged" };
  if (preference === "credit") return { tone: "credit", label: "Charge to account" };
  return { tone: "unpaid", label: "Unpaid" };
}

/** "200", "200.5", "₱1,000.00" -> whole centavos (20000), or null when it isn't an amount. */
export function toCentavos(input: string): number | null {
  const clean = input.replace(/[₱,\s]/g, "");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, fraction = ""] = clean.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

/** Whole centavos -> "90.00". */
export function fromCentavos(centavos: number): string {
  const sign = centavos < 0 ? "-" : "";
  const abs = Math.abs(centavos);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export type ChangePreview = { kind: "change"; amount: string } | { kind: "short"; amount: string } | null;

/**
 * What the cash helper shows while staff type (§5.7): the change, or how much
 * is still missing. Null while the input isn't an amount yet.
 */
export function changePreview(total: string, received: string): ChangePreview {
  const due = toCentavos(total);
  const got = toCentavos(received);
  if (due === null || got === null) return null;
  return got >= due ? { kind: "change", amount: fromCentavos(got - due) } : { kind: "short", amount: fromCentavos(due - got) };
}
