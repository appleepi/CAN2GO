/**
 * Credit, ledger and receipt fixtures for /dev/ui (development only). The
 * figures are what SQL would return for these entries (a unit test checks the
 * sums); the browser never adds money up itself.
 *
 * Ana Reyes (the staff customer fixture and the /account fixture are the same
 * person, so both screens must show the same figures, §13 Phase 5 Accept):
 * limit ₱500.00; her picked-up orders #056 (₱110.00) and #031 (₱85.00) were
 * charged; she paid ₱100.00 in cash; one GCash payment was voided (wrong
 * customer). Balance ₱95.00; #048 (₱50.00, Placed) is reserved; available
 * ₱355.00.
 */
import type { CreditEntry, CreditSummary, LedgerEntry, LedgerTotal, UnpaidOrder } from "@/lib/credit/types";
import type { FoundCustomer } from "@/lib/actions/credit";
import type { StaffOrderDetail } from "@/lib/orders/types";
import { FIXTURE_CUSTOMER_DETAIL } from "./accounts";
import { FIXTURE_BOARD_NOW, FIXTURE_ORDER_DETAIL_DONE, fixtureBoardOrder } from "./board";

const NOW = Date.parse(FIXTURE_BOARD_NOW);
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

export const FIXTURE_CREDIT_SUMMARY: CreditSummary = {
  customerId: FIXTURE_CUSTOMER_DETAIL.id,
  hasAccount: true,
  limit: "500.00",
  status: "active",
  balance: "95.00",
  reserved: "50.00",
  available: "355.00",
};

function entry(id: number, e: Partial<CreditEntry> & Pick<CreditEntry, "kind" | "method" | "amount" | "recordedAt">): CreditEntry {
  return {
    id: `00000000-0000-4000-8000-000000006${String(id).padStart(3, "0")}`,
    referenceNo: null,
    cashReceived: null,
    changeDue: null,
    recordedByName: "Kent Cruz",
    note: null,
    voidedAt: null,
    voidReason: null,
    orderCode: null,
    pickupNo: null,
    ...e,
  };
}

/** Newest first, as credit_history() returns them (staff names included: the staff view). */
export const FIXTURE_CREDIT_HISTORY: CreditEntry[] = [
  entry(4, { kind: "credit_payment", method: "gcash", amount: "100.00", referenceNo: "1009 555 000123", recordedAt: ago(25), voidedAt: ago(20), voidReason: "Wrong customer" }),
  entry(3, { kind: "credit_payment", method: "cash", amount: "100.00", cashReceived: "200.00", changeDue: "100.00", recordedAt: ago(30) }),
  entry(2, { kind: "credit_charge", method: "credit", amount: "85.00", orderCode: "C2G-WB6Y2K", pickupNo: 31, recordedAt: "2026-11-27T04:58:00Z" }),
  entry(1, { kind: "credit_charge", method: "credit", amount: "110.00", orderCode: "C2G-3RNX8E", pickupNo: 56, recordedAt: "2026-11-25T05:20:00Z", recordedByName: "Rosa Lim" }),
];

/** The same history as the customer gets it: no staff names. */
export const FIXTURE_MY_CREDIT_HISTORY: CreditEntry[] = FIXTURE_CREDIT_HISTORY.map((e) => ({ ...e, recordedByName: null }));

export const FIXTURE_CREDIT = { summary: FIXTURE_CREDIT_SUMMARY, history: FIXTURE_CREDIT_HISTORY, defaultLimit: "0.00" };

/**
 * customer_unpaid_orders() for Ana (D-101): #019 (₱75.00, picked up two hours
 * ago) was paid by GCash, the payment was voided (wrong reference) and nobody
 * collected again. It isn't a credit charge, so the balance doesn't change.
 */
export const FIXTURE_UNPAID_ORDERS: UnpaidOrder[] = [
  {
    orderId: "00000000-0000-4000-8000-000000003019",
    code: "C2G-PX3T9D",
    pickupNo: 19,
    orderDay: "2026-11-30",
    total: "75.00",
    completedAt: ago(120),
  },
];

/** The staff customer page with an unpaid order (gallery: staff-customer-unpaid). */
export const FIXTURE_CREDIT_UNPAID = { ...FIXTURE_CREDIT, unpaid: FIXTURE_UNPAID_ORDERS };

/** Checkout with too little credit: ₱40.00 available for a ₱110.00 order. */
export const FIXTURE_CREDIT_SHORT: CreditSummary = { ...FIXTURE_CREDIT_SUMMARY, balance: "410.00", reserved: "50.00", available: "40.00" };

/**
 * The hand-over of #045 (Ben Tan, ₱110.00, chose Charge to my account):
 * limit ₱500.00, balance ₱50.00; #045's own ₱110.00 is left out of reserved.
 */
export const FIXTURE_HANDOVER_CREDIT: CreditSummary = {
  customerId: fixtureBoardOrder(45).customerId,
  hasAccount: true,
  limit: "500.00",
  status: "active",
  balance: "50.00",
  reserved: "0.00",
  available: "450.00",
};

function ledger(id: number, e: Partial<LedgerEntry> & Pick<LedgerEntry, "kind" | "method" | "amount" | "recordedAt" | "customerName">): LedgerEntry {
  return {
    ...entry(100 + id, e),
    customerId: `00000000-0000-4000-8000-00000000e${String(id).padStart(3, "0")}`,
    voidedByName: null,
    canVoid: false,
    ...e,
  };
}

/** /staff/payments on Monday 30 Nov (signed in as Kent Cruz): his own entries today can be voided. */
export const FIXTURE_LEDGER: LedgerEntry[] = [
  ledger(1, { kind: "order_payment", method: "gcash", amount: "110.00", referenceNo: "1009 234 000009", orderCode: "C2G-4HKQ7M", pickupNo: 41,
    customerName: "Hector Lim", recordedAt: ago(78), voidedAt: ago(77), voidReason: "Wrong reference number", voidedByName: "Kent Cruz" }),
  ledger(2, { kind: "order_payment", method: "cash", amount: "110.00", cashReceived: "200.00", changeDue: "90.00", orderCode: "C2G-4HKQ7M", pickupNo: 41,
    customerName: "Hector Lim", recordedAt: ago(76), canVoid: true }),
  ledger(3, { kind: "order_payment", method: "gcash", amount: "105.00", referenceNo: "1009 234 567890", orderCode: "C2G-9TWXRB", pickupNo: 42,
    customerName: "Iris Navarro", recordedAt: ago(50), recordedByName: "Rosa Lim" }),
  ledger(4, { kind: "credit_charge", method: "credit", amount: "65.00", orderCode: "C2G-R2VN8K", pickupNo: 40, customerName: "Kaye Aquino", recordedAt: ago(44), canVoid: true }),
  ledger(5, { kind: "order_payment", method: "maya", amount: "75.00", referenceNo: "MY-2000000002", orderCode: "C2G-M3PZ8D", pickupNo: 43,
    customerName: "Jun Dela Cruz", recordedAt: ago(33), canVoid: true }),
  ledger(6, { kind: "credit_payment", method: "cash", amount: "100.00", cashReceived: "200.00", changeDue: "100.00", customerName: "Ana Reyes",
    customerId: FIXTURE_CUSTOMER_DETAIL.id, recordedAt: ago(30), canVoid: true }),
  ledger(7, { kind: "order_payment", method: "cash", amount: "100.00", cashReceived: "100.00", changeDue: "0.00", orderCode: "C2G-7YQ2NE", pickupNo: 47,
    customerName: "Ella Bautista", recordedAt: ago(10), canVoid: true, note: "Paid at the counter when ordering." }),
];

/** What staff_payment_totals() returns for FIXTURE_LEDGER (voided entries left out). */
export const FIXTURE_LEDGER_TOTALS: LedgerTotal[] = [
  { kind: "credit_charge", method: "credit", entries: 1, total: "65.00" },
  { kind: "credit_payment", method: "cash", entries: 1, total: "100.00" },
  { kind: "order_payment", method: "cash", entries: 2, total: "210.00" },
  { kind: "order_payment", method: "gcash", entries: 1, total: "105.00" },
  { kind: "order_payment", method: "maya", entries: 1, total: "75.00" },
];

export const FIXTURE_FOUND_CUSTOMER: FoundCustomer = { id: FIXTURE_CUSTOMER_DETAIL.id, fullName: "Ana Reyes", detail: "2026-00001" };

/** A receipt paid by GCash with a long reference and a long dish name (nothing may be cut off). */
export const FIXTURE_RECEIPT_GCASH: StaffOrderDetail = {
  ...fixtureBoardOrder(42),
  completedByName: "Rosa Lim",
  acceptedByName: "Rosa Lim",
  cancelledByName: null,
  cancelledByCustomer: false,
  payments: [
    {
      id: "00000000-0000-4000-8000-000000004201",
      kind: "order_payment",
      method: "gcash",
      referenceNo: "1009 234 567890 1234",
      amount: fixtureBoardOrder(42).total,
      cashReceived: null,
      changeDue: null,
      recordedByName: "Rosa Lim",
      recordedAt: ago(50),
      note: null,
      voidedAt: null,
      voidReason: null,
      canVoid: false,
    },
  ],
};

/** The cash receipt: #041, ₱200 for ₱110, change ₱90.00 (§7 flow 2). */
export const FIXTURE_RECEIPT_CASH: StaffOrderDetail = FIXTURE_ORDER_DETAIL_DONE;

/** A picked-up order whose payment was voided: "Payment voided. Collect it again." */
export const FIXTURE_ORDER_VOIDED: StaffOrderDetail = {
  ...FIXTURE_ORDER_DETAIL_DONE,
  payment: { status: "unpaid", method: null },
  payments: FIXTURE_ORDER_DETAIL_DONE.payments.map((p) => ({ ...p, voidedAt: ago(5), voidReason: "Counted twice", canVoid: false })),
};
