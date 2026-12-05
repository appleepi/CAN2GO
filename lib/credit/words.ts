/**
 * Credit accounts and ledger entries in words (§5.6, §5.7, §11). Every amount
 * here is computed in SQL; the browser only formats it, and the checkout only
 * COMPARES the total with the available credit to grey out the choice (the
 * server stays final: place_order refuses NOT_ENOUGH_CREDIT).
 */
import { formatPeso } from "@/lib/money";
import { METHOD_LABEL, toCentavos } from "@/lib/orders/payment";
import { formatPickupNo } from "@/lib/orders/status";
import type { CreditEntry, CreditStatus, CreditSummary, LedgerKind, LedgerTotal } from "./types";

export const KIND_LABEL: Record<LedgerKind, string> = {
  order_payment: "Order payment",
  credit_charge: "Charged to account",
  credit_payment: "Credit payment",
  credit_adjustment: "Adjustment",
};

export const CREDIT_STATUS_LABEL: Record<CreditStatus, string> = { active: "Active", suspended: "Suspended" };

/** "Active", "Suspended" or "No credit account". */
export function creditStatusText(summary: Pick<CreditSummary, "hasAccount" | "status">): string {
  if (!summary.hasAccount || !summary.status) return "No credit account";
  return CREDIT_STATUS_LABEL[summary.status];
}

/**
 * The checkout's "Charge to my account" (§5.3): shown only for an active
 * account with a limit above ₱0 (₱0 means no credit, §5.9); disabled when the
 * total is higher than the available credit.
 */
export function checkoutCreditChoice(summary: CreditSummary | null, total: string): { show: boolean; enough: boolean } {
  if (!summary || !summary.hasAccount || summary.status !== "active" || (toCentavos(summary.limit) ?? 0) <= 0) {
    return { show: false, enough: false };
  }
  const available = toCentavos(summary.available) ?? 0;
  const due = toCentavos(total) ?? Number.POSITIVE_INFINITY;
  return { show: true, enough: available >= due };
}

/** "Only ₱120.00 available on your account" (§8.3 row 9). */
export function notEnoughCreditText(available: string): string {
  return `Only ${formatPeso(available)} available on your account`;
}

/** How an entry changes the balance, for history lists: "+₱110.00", "−₱200.00", "−₱10.00". */
export function balanceEffect(entry: Pick<CreditEntry, "kind" | "amount">): string {
  const value = Number(entry.amount);
  const sign = entry.kind === "credit_payment" || value < 0 ? "−" : "+";
  return `${sign}${formatPeso(Math.abs(value))}`;
}

/** The line that says what an entry is: "Charged to account, order #047", "Credit payment, GCash". */
export function entryTitle(entry: Pick<CreditEntry, "kind" | "method" | "pickupNo">): string {
  const order = entry.pickupNo !== null ? `, order #${formatPickupNo(entry.pickupNo)}` : "";
  switch (entry.kind) {
    case "credit_charge":
      return `Charged to account${order}`;
    case "credit_adjustment":
      return "Adjustment";
    case "credit_payment":
      return `Credit payment, ${METHOD_LABEL[entry.method]}`;
    default:
      return `Order payment, ${METHOD_LABEL[entry.method]}${order}`;
  }
}

export type TotalsGroup = { title: string; rows: { label: string; entries: number; total: string }[] };

/** The money methods in the order the counter thinks of them. */
const METHOD_ORDER = ["cash", "gcash", "maya", "bank", "other", "credit", "adjustment"] as const;

/**
 * /staff/payments: SQL's totals by kind and method, grouped for reading
 * (§5.7: by method; charges to accounts; credit payments). No sums here.
 */
export function groupTotals(totals: LedgerTotal[]): TotalsGroup[] {
  const groups: { kind: LedgerKind; title: string }[] = [
    { kind: "order_payment", title: "Order payments" },
    { kind: "credit_payment", title: "Credit payments" },
    { kind: "credit_charge", title: "Charged to accounts" },
    { kind: "credit_adjustment", title: "Adjustments" },
  ];
  return groups
    .map(({ kind, title }) => ({
      title,
      rows: totals
        .filter((t) => t.kind === kind)
        .sort((a, b) => METHOD_ORDER.indexOf(a.method) - METHOD_ORDER.indexOf(b.method))
        .map((t) => ({ label: kind === "credit_charge" ? "On accounts" : METHOD_LABEL[t.method], entries: t.entries, total: t.total })),
    }))
    .filter((g) => g.rows.length > 0);
}
