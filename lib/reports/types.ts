/**
 * The five reports and the dashboard (FR-06, US-06, plan §5.8) as plain data.
 * Every amount and count is computed in SQL (supabase/migrations/
 * 20261127200000_reports.sql); lib/reports/map.ts only renames keys and
 * formats amounts as "1234.50" strings and minutes as "13.8".
 */
import type { LedgerKind as PaymentKind } from "@/lib/credit/types";
import type { PaymentMethod } from "@/lib/orders/types";
import type { CancelReason } from "@/lib/orders/status";

export const REPORT_TYPES = ["sales", "top-dishes", "orders", "payments", "credit"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export type ReportMeta = {
  type: ReportType;
  title: string;
  /** the tab's label on phones (the full title stays its accessible name) */
  short: string;
  /** one line under the title */
  intro: string;
  /** the SQL function */
  rpc: string;
  /** false: the report is "now" (credit balances) and has no date range */
  ranged: boolean;
};

export const REPORTS: Record<ReportType, ReportMeta> = {
  sales: {
    type: "sales",
    title: "Sales by day",
    short: "Sales",
    intro: "Picked-up orders only, at the order total, by how each was settled.",
    rpc: "report_sales",
    ranged: true,
  },
  "top-dishes": {
    type: "top-dishes",
    title: "Top dishes",
    short: "Top dishes",
    intro: "How many of each dish were sold on picked-up orders, and for how much.",
    rpc: "report_top_dishes",
    ranged: true,
  },
  orders: {
    type: "orders",
    title: "Orders and wait times",
    short: "Orders",
    intro: "Orders placed in the range: where they are now, how long they took, why some were cancelled.",
    rpc: "report_orders",
    ranged: true,
  },
  payments: {
    type: "payments",
    title: "Payments and collections",
    short: "Payments",
    intro: "Money received (order payments and credit payments), charges to accounts and the cash expected in the drawer.",
    rpc: "report_payments",
    ranged: true,
  },
  credit: {
    type: "credit",
    title: "Credit balances",
    short: "Credit",
    intro: "Every customer who owes the canteen money right now.",
    rpc: "report_credit",
    ranged: false,
  },
};

export function isReportType(value: unknown): value is ReportType {
  return typeof value === "string" && (REPORT_TYPES as readonly string[]).includes(value);
}

/** Canteen days (Asia/Manila), both ends included: "2026-11-30". */
export type ReportRange = { from: string; to: string };

/** Sales by settlement: the order's one non-voided entry; unpaid = its settlement was voided. */
export type SalesFigures = {
  pickedUp: number;
  gross: string;
  average: string;
  cash: string;
  gcash: string;
  maya: string;
  bank: string;
  other: string;
  credit: string;
  unpaid: string;
  cancelled: number;
};

export type SalesReport = ReportRange & { days: (SalesFigures & { day: string })[]; totals: SalesFigures };

export type TopDish = { rank: number; dishId: string; name: string; category: string; quantity: number; sales: string; orders: number };

export type TopDishesReport = ReportRange & {
  dishes: TopDish[];
  totals: { dishes: number; quantity: number; sales: string; orders: number };
};

/** Minutes with one decimal ("13.8"), null when no order was measured. */
export type WaitFigures = { orders: number; average: string | null; p90: string | null };

export type OrdersReport = ReportRange & {
  byStatus: { total: number; pending: number; processing: number; ready: number; completed: number; cancelled: number };
  placedToReady: WaitFigures;
  readyToPickedUp: WaitFigures;
  cancellations: { reason: CancelReason; orders: number }[];
  /** hour of the day placed (0-23, Manila), only hours with orders */
  byHour: { hour: number; orders: number }[];
};

export type VoidedEntry = {
  id: string;
  recordedAt: string;
  kind: PaymentKind;
  method: PaymentMethod;
  referenceNo: string | null;
  amount: string;
  customerName: string;
  orderCode: string | null;
  pickupNo: number | null;
  recordedByName: string | null;
  voidedAt: string;
  voidedByName: string | null;
  voidReason: string;
};

export type PaymentsReport = ReportRange & {
  rows: { day: string; kind: PaymentKind; method: PaymentMethod; entries: number; amount: string }[];
  byKind: { kind: PaymentKind; method: PaymentMethod; entries: number; amount: string }[];
  collectedByMethod: { method: PaymentMethod; entries: number; amount: string }[];
  cashByDay: { day: string; entries: number; cash: string }[];
  totals: {
    entries: number;
    orderPayments: string;
    creditPayments: string;
    collected: string;
    charged: string;
    adjustments: string;
    cashExpected: string;
    voided: number;
  };
  voided: VoidedEntry[];
};

export type CreditRow = {
  customerId: string;
  customerName: string;
  status: "active" | "suspended" | null;
  limit: string;
  balance: string;
  reserved: string;
  available: string;
  lastPaymentAt: string | null;
  oldestUnpaidAt: string | null;
  oldestUnpaidDays: number | null;
};

export type CreditReport = {
  asOf: string;
  rows: CreditRow[];
  totals: { customers: number; outstanding: string; limit: string; available: string };
};

export type ReportData =
  | { type: "sales"; data: SalesReport }
  | { type: "top-dishes"; data: TopDishesReport }
  | { type: "orders"; data: OrdersReport }
  | { type: "payments"; data: PaymentsReport }
  | { type: "credit"; data: CreditReport };

/** The tiles at the top of /staff (staff_dashboard()). */
export type Dashboard = {
  day: string;
  now: string;
  ordersToday: number;
  new: number;
  preparing: number;
  inQueue: number;
  ready: number;
  pickedUp: number;
  cancelled: number;
  salesToday: string;
  collectedToday: string;
  collectedByMethod: { method: PaymentMethod; amount: string }[];
  chargedToday: string;
  creditOutstanding: string;
  soldOut: { count: number; names: string[] };
  avgWaitMinutes: string | null;
};
