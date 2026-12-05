/**
 * Database rows -> the plain shapes in lib/credit/types.ts (credit_summary(),
 * credit_history(), customer_unpaid_orders(), staff_payment_entries(),
 * staff_payment_totals()).
 * PostgREST may send numeric as a number or a string; money() makes it "0.00".
 */
import { money } from "@/lib/data/order-rows";
import type { CreditEntry, CreditStatus, CreditSummary, LedgerEntry, LedgerKind, LedgerTotal, UnpaidOrder } from "./types";
import type { PaymentMethod } from "@/lib/orders/types";

type Num = string | number;
const moneyOrNull = (v: Num | null): string | null => (v === null || v === undefined ? null : money(v));

export type CreditSummaryRow = {
  customer_id: string;
  has_account: boolean;
  credit_limit: Num;
  status: CreditStatus | null;
  balance: Num;
  reserved: Num;
  available: Num;
};

export function toCreditSummary(r: CreditSummaryRow): CreditSummary {
  return {
    customerId: r.customer_id,
    hasAccount: r.has_account,
    limit: money(r.credit_limit),
    status: r.status,
    balance: money(r.balance),
    reserved: money(r.reserved),
    available: money(r.available),
  };
}

export type CreditEntryRow = {
  id: string;
  kind: LedgerKind;
  method: PaymentMethod;
  reference_no: string | null;
  amount: Num;
  cash_received: Num | null;
  change_due: Num | null;
  recorded_at: string;
  recorded_by_name: string | null;
  note: string | null;
  voided_at: string | null;
  void_reason: string | null;
  order_code: string | null;
  pickup_no: number | null;
};

export function toCreditEntry(r: CreditEntryRow): CreditEntry {
  return {
    id: r.id,
    kind: r.kind,
    method: r.method,
    referenceNo: r.reference_no,
    amount: money(r.amount),
    cashReceived: moneyOrNull(r.cash_received),
    changeDue: moneyOrNull(r.change_due),
    recordedAt: r.recorded_at,
    recordedByName: r.recorded_by_name,
    note: r.note,
    voidedAt: r.voided_at,
    voidReason: r.void_reason,
    orderCode: r.order_code,
    pickupNo: r.pickup_no,
  };
}

export type LedgerEntryRow = CreditEntryRow & {
  customer_id: string;
  customer_name: string;
  voided_by_name: string | null;
  can_void: boolean;
};

export function toLedgerEntry(r: LedgerEntryRow): LedgerEntry {
  return { ...toCreditEntry(r), customerId: r.customer_id, customerName: r.customer_name, voidedByName: r.voided_by_name, canVoid: r.can_void };
}

export type LedgerTotalRow = { kind: LedgerKind; method: PaymentMethod; entries: number; total: Num };

export function toLedgerTotal(r: LedgerTotalRow): LedgerTotal {
  return { kind: r.kind, method: r.method, entries: r.entries, total: money(r.total) };
}

export type UnpaidOrderRow = { order_id: string; code: string; pickup_no: number; order_day: string; total: Num; completed_at: string };

export function toUnpaidOrder(r: UnpaidOrderRow): UnpaidOrder {
  return { orderId: r.order_id, code: r.code, pickupNo: r.pickup_no, orderDay: r.order_day, total: money(r.total), completedAt: r.completed_at };
}
