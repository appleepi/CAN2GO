/**
 * Plain data shapes for credit accounts and the ledger (§5.7, §8.3, §9).
 * lib/credit/rows.ts makes them from the SQL rows; the components take them as
 * props, so /dev/ui can feed them fixtures. Money stays a numeric(10,2)
 * string ("410.00"): the browser only formats it.
 */
import type { PaymentMethod } from "@/lib/orders/types";

export type CreditStatus = "active" | "suspended";

/** credit_summary(): one function feeds the staff and the customer pages. */
export type CreditSummary = {
  customerId: string;
  /** false = no credit account yet (limit 0, status null) */
  hasAccount: boolean;
  limit: string;
  status: CreditStatus | null;
  /** Σ charges − Σ credit payments + Σ adjustments (non-voided) */
  balance: string;
  /** Σ totals of orders in progress with "Charge to my account", not charged yet */
  reserved: string;
  /** max(0, limit − max(balance, 0) − reserved); 0 unless the account is active (D-99) */
  available: string;
};

/**
 * A picked-up order whose settlement was voided and not collected again
 * (customer_unpaid_orders(), D-101). It isn't in the credit balance, so the
 * credit section lists it separately.
 */
export type UnpaidOrder = {
  orderId: string;
  code: string;
  pickupNo: number;
  /** the canteen day, "2026-12-01" */
  orderDay: string;
  total: string;
  completedAt: string;
};

export type LedgerKind = "order_payment" | "credit_charge" | "credit_payment" | "credit_adjustment";

/** One entry of a customer's credit history (credit_history()). */
export type CreditEntry = {
  id: string;
  kind: LedgerKind;
  method: PaymentMethod;
  referenceNo: string | null;
  /** adjustments may be negative ("-10.00") */
  amount: string;
  cashReceived: string | null;
  changeDue: string | null;
  recordedAt: string;
  /** staff see who recorded it; customers get null */
  recordedByName: string | null;
  note: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  orderCode: string | null;
  pickupNo: number | null;
};

/** One entry of the day's ledger on /staff/payments (staff_payment_entries()). */
export type LedgerEntry = CreditEntry & {
  customerId: string;
  customerName: string;
  voidedByName: string | null;
  /** may the signed-in staff member void it (own entry, same day; admins any)? */
  canVoid: boolean;
};

/** The day's totals by kind and method, voided entries left out (staff_payment_totals()). */
export type LedgerTotal = { kind: LedgerKind; method: PaymentMethod; entries: number; total: string };
