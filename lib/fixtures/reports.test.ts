/**
 * The report fixtures are consistent: every total equals its parts, as the
 * SQL functions guarantee (tests/db/06_reports.test.ts), so the gallery never
 * shows figures that don't add up.
 */
import { describe, expect, it } from "vitest";
import {
  FIXTURE_CREDIT_REPORT_RAW,
  FIXTURE_DASHBOARD_RAW,
  FIXTURE_ORDERS_RAW,
  FIXTURE_PAYMENTS_RAW,
  FIXTURE_SALES_RAW,
  FIXTURE_TOP_DISHES_RAW,
} from "./reports";

const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;
const round2 = (x: number) => Math.round(x * 100) / 100;
const SETTLEMENTS = ["cash", "gcash", "maya", "bank", "other", "credit", "unpaid"] as const;

describe("report fixtures add up", () => {
  it("sales: each day's settlements = its gross, the days = the totals, averages = gross / orders", () => {
    const { days, totals } = FIXTURE_SALES_RAW;
    for (const d of days) {
      expect(sum(SETTLEMENTS.map((k) => d[k])), d.day).toBe(d.gross);
      expect(d.average, d.day).toBe(round2(d.gross / d.picked_up));
    }
    for (const k of [...SETTLEMENTS, "gross", "picked_up", "cancelled"] as const) expect(totals[k], k).toBe(sum(days.map((d) => d[k])));
    expect(totals.average).toBe(round2(totals.gross / totals.picked_up));
  });

  it("top dishes: ranked by quantity then sales, totals = the list, sales = gross sales", () => {
    const { dishes, totals } = FIXTURE_TOP_DISHES_RAW;
    for (let i = 1; i < dishes.length; i++) {
      const [a, b] = [dishes[i - 1], dishes[i]];
      expect(a.quantity > b.quantity || (a.quantity === b.quantity && a.sales >= b.sales), b.name).toBe(true);
    }
    expect(totals.dishes).toBe(dishes.length);
    expect(totals.quantity).toBe(sum(dishes.map((d) => d.quantity)));
    expect(totals.sales).toBe(sum(dishes.map((d) => d.sales)));
    expect(totals.sales).toBe(FIXTURE_SALES_RAW.totals.gross);
    expect(totals.orders).toBe(FIXTURE_SALES_RAW.totals.picked_up);
  });

  it("orders: statuses, hours and reasons add up to the total", () => {
    const { by_status: s, by_hour, cancellations } = FIXTURE_ORDERS_RAW;
    expect(s.pending + s.processing + s.ready + s.completed + s.cancelled).toBe(s.total);
    expect(sum(by_hour.map((h) => h.orders))).toBe(s.total);
    expect(sum(cancellations.map((c) => c.orders))).toBe(s.cancelled);
    expect(s.completed).toBe(FIXTURE_SALES_RAW.totals.picked_up);
    expect(s.cancelled).toBe(FIXTURE_SALES_RAW.totals.cancelled);
  });

  it("payments: rows -> by kind, collections by method, cash by day and the totals", () => {
    const p = FIXTURE_PAYMENTS_RAW;
    for (const k of p.by_kind) {
      const rows = p.rows.filter((r) => r.kind === k.kind && r.method === k.method);
      expect([k.entries, k.amount], `${k.kind} ${k.method}`).toEqual([sum(rows.map((r) => r.entries)), sum(rows.map((r) => r.amount))]);
    }
    const money = p.rows.filter((r) => r.kind === "order_payment" || r.kind === "credit_payment");
    for (const m of p.collected_by_method) {
      const rows = money.filter((r) => r.method === m.method);
      expect([m.entries, m.amount], m.method).toEqual([sum(rows.map((r) => r.entries)), sum(rows.map((r) => r.amount))]);
    }
    for (const c of p.cash_by_day) {
      const rows = money.filter((r) => r.method === "cash" && r.day === c.day);
      expect([c.entries, c.cash], c.day).toEqual([sum(rows.map((r) => r.entries)), sum(rows.map((r) => r.amount))]);
    }
    const kind = (k: string) => sum(p.rows.filter((r) => r.kind === k).map((r) => r.amount));
    expect(p.totals).toEqual({
      entries: sum(p.rows.map((r) => r.entries)),
      order_payments: kind("order_payment"),
      credit_payments: kind("credit_payment"),
      collected: kind("order_payment") + kind("credit_payment"),
      charged: kind("credit_charge"),
      adjustments: kind("credit_adjustment"),
      cash_expected: sum(p.cash_by_day.map((c) => c.cash)),
      voided: p.voided.length,
    });
    // the charges are the sales charged to accounts (no money moved)
    expect(p.totals.charged).toBe(FIXTURE_SALES_RAW.totals.credit);
  });

  it("credit: available = max(0, limit - max(balance, 0) - reserved) for active accounts (D-99); totals = the rows", () => {
    const { rows, totals } = FIXTURE_CREDIT_REPORT_RAW;
    for (const r of rows) {
      expect(r.available, r.customer_name).toBe(r.status === "active" ? Math.max(0, r.credit_limit - Math.max(r.balance, 0) - r.reserved) : 0);
    }
    expect(totals).toEqual({
      customers: rows.length,
      outstanding: sum(rows.map((r) => r.balance)),
      credit_limit: sum(rows.map((r) => r.credit_limit)),
      available: sum(rows.map((r) => r.available)),
    });
    expect(FIXTURE_DASHBOARD_RAW.credit_outstanding).toBe(totals.outstanding);
  });

  it("dashboard: statuses add up to orders today, methods to collected", () => {
    const d = FIXTURE_DASHBOARD_RAW;
    expect(d.new + d.preparing + d.ready + d.picked_up + d.cancelled).toBe(d.orders_today);
    expect(d.in_queue).toBe(d.new + d.preparing);
    expect(sum(d.collected_by_method.map((m) => m.amount))).toBe(d.collected_today);
    expect(d.sold_out.count).toBe(d.sold_out.names.length);
  });
});
