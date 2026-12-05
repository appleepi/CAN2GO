/**
 * Report JSON from SQL -> the shapes in lib/reports/types.ts. Renaming and
 * formatting only: amounts become "1234.50" strings (the 2 decimals SQL
 * computed), minutes "13.8"; nothing is added up here. Lenient about missing
 * keys: a missing list is empty, a missing amount "0.00", a missing count 0.
 */
import type { CancelReason } from "@/lib/orders/status";
import type { PaymentMethod } from "@/lib/orders/types";
import type { LedgerKind } from "@/lib/credit/types";
import type {
  CreditReport,
  Dashboard,
  OrdersReport,
  PaymentsReport,
  ReportData,
  ReportType,
  SalesFigures,
  SalesReport,
  TopDishesReport,
  WaitFigures,
} from "./types";

type J = Record<string, unknown>;

const obj = (v: unknown): J => (v && typeof v === "object" && !Array.isArray(v) ? (v as J) : {});
const list = (v: unknown): J[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown): string => (v == null ? "" : String(v));
const opt = (v: unknown): string | null => (v == null || v === "" ? null : String(v));
const int = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};
const optInt = (v: unknown): number | null => (v == null ? null : int(v));

/** An amount from SQL (a JSON number or a numeric string) as "1234.50". */
export function amount(v: unknown): string {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n.toFixed(2) : "0.00";
}

/** Minutes from SQL as "13.8"; null stays null (nothing measured). */
export function minutes(v: unknown): string | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(1) : null;
}

function salesFigures(r: J): SalesFigures {
  return {
    pickedUp: int(r.picked_up),
    gross: amount(r.gross),
    average: amount(r.average),
    cash: amount(r.cash),
    gcash: amount(r.gcash),
    maya: amount(r.maya),
    bank: amount(r.bank),
    other: amount(r.other),
    credit: amount(r.credit),
    unpaid: amount(r.unpaid),
    cancelled: int(r.cancelled),
  };
}

export function mapSales(raw: unknown): SalesReport {
  const j = obj(raw);
  return {
    from: str(j.from),
    to: str(j.to),
    days: list(j.days).map((d) => ({ day: str(d.day), ...salesFigures(d) })),
    totals: salesFigures(obj(j.totals)),
  };
}

export function mapTopDishes(raw: unknown): TopDishesReport {
  const j = obj(raw);
  const t = obj(j.totals);
  return {
    from: str(j.from),
    to: str(j.to),
    dishes: list(j.dishes).map((d) => ({
      rank: int(d.rank),
      dishId: str(d.dish_id),
      name: str(d.name),
      category: str(d.category),
      quantity: int(d.quantity),
      sales: amount(d.sales),
      orders: int(d.orders),
    })),
    totals: { dishes: int(t.dishes), quantity: int(t.quantity), sales: amount(t.sales), orders: int(t.orders) },
  };
}

const wait = (v: unknown): WaitFigures => {
  const w = obj(v);
  return { orders: int(w.orders), average: minutes(w.average), p90: minutes(w.p90) };
};

export function mapOrders(raw: unknown): OrdersReport {
  const j = obj(raw);
  const s = obj(j.by_status);
  return {
    from: str(j.from),
    to: str(j.to),
    byStatus: {
      total: int(s.total),
      pending: int(s.pending),
      processing: int(s.processing),
      ready: int(s.ready),
      completed: int(s.completed),
      cancelled: int(s.cancelled),
    },
    placedToReady: wait(j.placed_to_ready),
    readyToPickedUp: wait(j.ready_to_picked_up),
    cancellations: list(j.cancellations).map((c) => ({ reason: str(c.reason) as CancelReason, orders: int(c.orders) })),
    byHour: list(j.by_hour).map((h) => ({ hour: int(h.hour), orders: int(h.orders) })),
  };
}

export function mapPayments(raw: unknown): PaymentsReport {
  const j = obj(raw);
  const t = obj(j.totals);
  const kind = (v: unknown) => str(v) as LedgerKind;
  const method = (v: unknown) => str(v) as PaymentMethod;
  return {
    from: str(j.from),
    to: str(j.to),
    rows: list(j.rows).map((r) => ({ day: str(r.day), kind: kind(r.kind), method: method(r.method), entries: int(r.entries), amount: amount(r.amount) })),
    byKind: list(j.by_kind).map((r) => ({ kind: kind(r.kind), method: method(r.method), entries: int(r.entries), amount: amount(r.amount) })),
    collectedByMethod: list(j.collected_by_method).map((r) => ({ method: method(r.method), entries: int(r.entries), amount: amount(r.amount) })),
    cashByDay: list(j.cash_by_day).map((r) => ({ day: str(r.day), entries: int(r.entries), cash: amount(r.cash) })),
    totals: {
      entries: int(t.entries),
      orderPayments: amount(t.order_payments),
      creditPayments: amount(t.credit_payments),
      collected: amount(t.collected),
      charged: amount(t.charged),
      adjustments: amount(t.adjustments),
      cashExpected: amount(t.cash_expected),
      voided: int(t.voided),
    },
    voided: list(j.voided).map((v) => ({
      id: str(v.id),
      recordedAt: str(v.recorded_at),
      kind: kind(v.kind),
      method: method(v.method),
      referenceNo: opt(v.reference_no),
      amount: amount(v.amount),
      customerName: str(v.customer_name),
      orderCode: opt(v.order_code),
      pickupNo: optInt(v.pickup_no),
      recordedByName: opt(v.recorded_by_name),
      voidedAt: str(v.voided_at),
      voidedByName: opt(v.voided_by_name),
      voidReason: str(v.void_reason),
    })),
  };
}

export function mapCredit(raw: unknown): CreditReport {
  const j = obj(raw);
  const t = obj(j.totals);
  return {
    asOf: str(j.as_of),
    rows: list(j.rows).map((r) => {
      const status = str(r.status);
      return {
        customerId: str(r.customer_id),
        customerName: str(r.customer_name),
        status: status === "active" || status === "suspended" ? status : null,
        limit: amount(r.credit_limit),
        balance: amount(r.balance),
        reserved: amount(r.reserved),
        available: amount(r.available),
        lastPaymentAt: opt(r.last_payment_at),
        oldestUnpaidAt: opt(r.oldest_unpaid_at),
        oldestUnpaidDays: optInt(r.oldest_unpaid_days),
      };
    }),
    totals: { customers: int(t.customers), outstanding: amount(t.outstanding), limit: amount(t.credit_limit), available: amount(t.available) },
  };
}

export function mapReport(type: ReportType, raw: unknown): ReportData {
  switch (type) {
    case "sales":
      return { type, data: mapSales(raw) };
    case "top-dishes":
      return { type, data: mapTopDishes(raw) };
    case "orders":
      return { type, data: mapOrders(raw) };
    case "payments":
      return { type, data: mapPayments(raw) };
    case "credit":
      return { type, data: mapCredit(raw) };
  }
}

export function mapDashboard(raw: unknown): Dashboard {
  const j = obj(raw);
  const sold = obj(j.sold_out);
  return {
    day: str(j.day),
    now: str(j.now),
    ordersToday: int(j.orders_today),
    new: int(j.new),
    preparing: int(j.preparing),
    inQueue: int(j.in_queue),
    ready: int(j.ready),
    pickedUp: int(j.picked_up),
    cancelled: int(j.cancelled),
    salesToday: amount(j.sales_today),
    collectedToday: amount(j.collected_today),
    collectedByMethod: list(j.collected_by_method).map((m) => ({ method: str(m.method) as PaymentMethod, amount: amount(m.amount) })),
    chargedToday: amount(j.charged_today),
    creditOutstanding: amount(j.credit_outstanding),
    soldOut: { count: int(sold.count), names: Array.isArray(sold.names) ? sold.names.map(str) : [] },
    avgWaitMinutes: minutes(j.avg_wait_minutes),
  };
}
