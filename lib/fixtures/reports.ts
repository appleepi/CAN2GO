/**
 * Report and dashboard fixtures for the /dev/ui gallery (development only).
 * Written as the SQL functions return them (snake_case JSON) and passed
 * through the real mappers, so the gallery also exercises lib/reports/map.ts.
 * A week of DEMO figures, Mon 30 Nov – Sat 5 Dec 2026; "today" is Sat 5 Dec.
 * lib/fixtures/reports.test.ts checks that every total equals its parts.
 */
import { mapCredit, mapDashboard, mapOrders, mapPayments, mapSales, mapTopDishes } from "@/lib/reports/map";
import type { ReportData, ReportRange } from "@/lib/reports/types";
import { FIXTURE_BOARD_DAY, FIXTURE_BOARD_NOW } from "./board";

export const FIXTURE_REPORT_TODAY = "2026-12-05";
export const FIXTURE_REPORT_NOW = "2026-12-05T08:30:00Z"; // 4:30 PM in Manila
export const FIXTURE_REPORT_RANGE: ReportRange = { from: "2026-11-30", to: "2026-12-05" };

const { from, to } = FIXTURE_REPORT_RANGE;

// day, picked up, gross, average, cash, gcash, maya, bank, other, credit, unpaid, cancelled
const SALES_DAYS: [string, number, number, number, number, number, number, number, number, number, number, number][] = [
  ["2026-11-30", 38, 3215, 84.61, 1870, 645, 380, 120, 0, 200, 0, 2],
  ["2026-12-01", 42, 3560, 84.76, 2010, 760, 415, 95, 60, 220, 0, 1],
  ["2026-12-02", 35, 2905, 83.0, 1640, 590, 300, 0, 0, 315, 60, 3],
  ["2026-12-03", 40, 3380, 84.5, 1925, 700, 455, 110, 0, 190, 0, 0],
  ["2026-12-04", 44, 3795, 86.25, 2180, 815, 470, 0, 85, 245, 0, 2],
  ["2026-12-05", 18, 1410, 78.33, 905, 280, 150, 0, 0, 75, 0, 1],
];

const salesRow = ([day, picked_up, gross, average, cash, gcash, maya, bank, other, credit, unpaid, cancelled]: (typeof SALES_DAYS)[number]) => ({
  day, picked_up, gross, average, cash, gcash, maya, bank, other, credit, unpaid, cancelled,
});

export const FIXTURE_SALES_RAW = {
  from,
  to,
  days: SALES_DAYS.map(salesRow),
  totals: { picked_up: 217, gross: 18265, average: 84.17, cash: 10530, gcash: 3790, maya: 2170, bank: 325, other: 145, credit: 1245, unpaid: 60, cancelled: 9 },
};

// name, category, quantity, sales, orders (ranked: quantity, then sales, then name)
const DISHES: [string, string, number, number, number][] = [
  ["Iced tea", "Drinks", 58, 1160, 52],
  ["Extra rice", "Add-ons", 51, 765, 39],
  ["Chicken adobo with rice", "Rice meals", 46, 3450, 41],
  ["Tapsilog", "Breakfast", 33, 2805, 33],
  ["Pancit canton", "Noodles", 31, 1395, 24],
  ["Turon", "Snacks", 29, 435, 17],
  ["Fried chicken with rice", "Rice meals", 27, 2160, 27],
  ["Bottled water", "Drinks", 24, 480, 23],
  ["Pork sinigang with rice", "Rice meals", 19, 1615, 19],
  ["Lumpiang shanghai", "Snacks", 18, 540, 15],
  ["Sago't gulaman", "Drinks", 15, 300, 14],
  ["Longsilog", "Breakfast", 14, 1050, 14],
  ["Halo-halo", "Desserts", 12, 660, 12],
  ["Siopao", "Snacks", 10, 300, 9],
  ["Leche flan", "Desserts", 9, 270, 9],
  ["Chicken curry with rice", "Rice meals", 8, 600, 8],
  ["Hot coffee", "Drinks", 8, 120, 8],
  ["Kwek-kwek", "Snacks", 4, 80, 4],
  ["Banana cue", "Snacks", 4, 60, 3],
  ["Calamansi juice", "Drinks", 1, 20, 1],
];

export const FIXTURE_TOP_DISHES_RAW = {
  from,
  to,
  dishes: DISHES.map(([name, category, quantity, sales, orders], i) => ({
    rank: i + 1,
    dish_id: `3f0c1a7e-0000-4000-8000-${String(100 + i).padStart(12, "0")}`,
    name,
    category,
    quantity,
    sales,
    orders,
  })),
  totals: { dishes: 20, quantity: 421, sales: 18265, orders: 217 },
};

export const FIXTURE_ORDERS_RAW = {
  from,
  to,
  by_status: { total: 236, pending: 4, processing: 3, ready: 3, completed: 217, cancelled: 9 },
  placed_to_ready: { orders: 205, average: 11.4, p90: 19 },
  ready_to_picked_up: { orders: 217, average: 4.2, p90: 9 },
  cancellations: [
    { reason: "customer_request", orders: 3 },
    { reason: "sold_out", orders: 4 },
    { reason: "not_picked_up", orders: 1 },
    { reason: "canteen_closing", orders: 0 },
    { reason: "other", orders: 1 },
  ],
  by_hour: [
    [7, 18], [8, 22], [9, 19], [10, 31], [11, 58], [12, 47], [13, 17], [14, 11], [15, 8], [16, 5],
  ].map(([hour, orders]) => ({ hour, orders })),
};

// day, kind, method, entries, amount (voided entries left out)
const PAYMENT_ROWS: [string, string, string, number, number][] = [
  ["2026-11-30", "order_payment", "cash", 22, 1870],
  ["2026-11-30", "order_payment", "gcash", 8, 645],
  ["2026-11-30", "order_payment", "maya", 5, 380],
  ["2026-11-30", "order_payment", "bank", 2, 120],
  ["2026-11-30", "credit_charge", "credit", 3, 200],
  ["2026-12-01", "order_payment", "cash", 24, 2010],
  ["2026-12-01", "order_payment", "gcash", 9, 760],
  ["2026-12-01", "order_payment", "maya", 5, 415],
  ["2026-12-01", "order_payment", "bank", 1, 95],
  ["2026-12-01", "order_payment", "other", 1, 60],
  ["2026-12-01", "credit_charge", "credit", 3, 220],
  ["2026-12-01", "credit_payment", "cash", 1, 200],
  ["2026-12-02", "order_payment", "cash", 19, 1640],
  ["2026-12-02", "order_payment", "gcash", 7, 590],
  ["2026-12-02", "order_payment", "maya", 4, 300],
  ["2026-12-02", "credit_charge", "credit", 3, 315],
  ["2026-12-02", "credit_payment", "gcash", 1, 300],
  ["2026-12-03", "order_payment", "cash", 23, 1925],
  ["2026-12-03", "order_payment", "gcash", 8, 700],
  ["2026-12-03", "order_payment", "maya", 5, 455],
  ["2026-12-03", "order_payment", "bank", 1, 110],
  ["2026-12-03", "credit_charge", "credit", 2, 190],
  ["2026-12-03", "credit_payment", "cash", 1, 250],
  ["2026-12-04", "order_payment", "cash", 27, 2180],
  ["2026-12-04", "order_payment", "gcash", 10, 815],
  ["2026-12-04", "order_payment", "maya", 5, 470],
  ["2026-12-04", "order_payment", "other", 1, 85],
  ["2026-12-04", "credit_charge", "credit", 3, 245],
  ["2026-12-04", "credit_payment", "cash", 1, 150],
  ["2026-12-04", "credit_payment", "gcash", 1, 150],
  ["2026-12-04", "credit_adjustment", "adjustment", 1, -10],
  ["2026-12-05", "order_payment", "cash", 13, 905],
  ["2026-12-05", "order_payment", "gcash", 3, 280],
  ["2026-12-05", "order_payment", "maya", 2, 150],
  ["2026-12-05", "credit_charge", "credit", 1, 75],
];

export const FIXTURE_PAYMENTS_RAW = {
  from,
  to,
  rows: PAYMENT_ROWS.map(([day, kind, method, entries, amount]) => ({ day, kind, method, entries, amount })),
  by_kind: [
    { kind: "order_payment", method: "cash", entries: 128, amount: 10530 },
    { kind: "order_payment", method: "gcash", entries: 45, amount: 3790 },
    { kind: "order_payment", method: "maya", entries: 26, amount: 2170 },
    { kind: "order_payment", method: "bank", entries: 4, amount: 325 },
    { kind: "order_payment", method: "other", entries: 2, amount: 145 },
    { kind: "credit_charge", method: "credit", entries: 15, amount: 1245 },
    { kind: "credit_payment", method: "cash", entries: 3, amount: 600 },
    { kind: "credit_payment", method: "gcash", entries: 2, amount: 450 },
    { kind: "credit_adjustment", method: "adjustment", entries: 1, amount: -10 },
  ],
  collected_by_method: [
    { method: "cash", entries: 131, amount: 11130 },
    { method: "gcash", entries: 47, amount: 4240 },
    { method: "maya", entries: 26, amount: 2170 },
    { method: "bank", entries: 4, amount: 325 },
    { method: "other", entries: 2, amount: 145 },
  ],
  cash_by_day: [
    { day: "2026-11-30", entries: 22, cash: 1870 },
    { day: "2026-12-01", entries: 25, cash: 2210 },
    { day: "2026-12-02", entries: 19, cash: 1640 },
    { day: "2026-12-03", entries: 24, cash: 2175 },
    { day: "2026-12-04", entries: 28, cash: 2330 },
    { day: "2026-12-05", entries: 13, cash: 905 },
  ],
  totals: {
    entries: 226,
    order_payments: 16960,
    credit_payments: 1050,
    collected: 18010,
    charged: 1245,
    adjustments: -10,
    cash_expected: 11130,
    voided: 2,
  },
  voided: [
    {
      id: "5d1e0000-0000-4000-8000-000000000001",
      recorded_at: "2026-12-02T04:12:00Z",
      kind: "order_payment",
      method: "gcash",
      reference_no: "1009 234 567890",
      amount: 60,
      customer_name: "Gina Ramos",
      order_code: "C2G-ZP5WJC",
      pickup_no: 27,
      recorded_by_name: "Kent Cruz",
      voided_at: "2026-12-02T05:40:00Z",
      voided_by_name: "Demo Owner",
      void_reason: "Wrong reference number",
    },
    {
      id: "5d1e0000-0000-4000-8000-000000000002",
      recorded_at: "2026-12-04T03:05:00Z",
      kind: "order_payment",
      method: "cash",
      reference_no: null,
      amount: 85,
      customer_name: "Dino Mercado",
      order_code: "C2G-K8RD3F",
      pickup_no: 19,
      recorded_by_name: "Kent Cruz",
      voided_at: "2026-12-04T03:07:00Z",
      voided_by_name: "Kent Cruz",
      void_reason: "Recorded on the wrong order",
    },
  ],
};

export const FIXTURE_CREDIT_REPORT_RAW = {
  as_of: FIXTURE_REPORT_NOW,
  rows: [
    {
      customer_id: "3f0c1a7e-0000-4000-8000-000000000010", customer_name: "Jun Dela Cruz", status: "active",
      credit_limit: 300, balance: 205, reserved: 0, available: 95,
      last_payment_at: "2026-12-02T07:30:00Z", oldest_unpaid_at: "2026-11-26T08:05:00Z", oldest_unpaid_days: 9,
    },
    {
      customer_id: "3f0c1a7e-0000-4000-8000-000000000005", customer_name: "Ella Bautista", status: "active",
      credit_limit: 400, balance: 120, reserved: 0, available: 280,
      last_payment_at: "2026-11-24T08:30:00Z", oldest_unpaid_at: "2026-12-01T04:10:00Z", oldest_unpaid_days: 4,
    },
    {
      customer_id: "3f0c1a7e-0000-4000-8000-000000000011", customer_name: "Kaye Aquino", status: "suspended",
      credit_limit: 200, balance: 65, reserved: 0, available: 0,
      last_payment_at: null, oldest_unpaid_at: "2026-11-30T02:44:00Z", oldest_unpaid_days: 5,
    },
    {
      customer_id: "3f0c1a7e-0000-4000-8000-000000000006", customer_name: "Franco Villanueva", status: "active",
      credit_limit: 500, balance: 50, reserved: 95, available: 355,
      last_payment_at: "2026-12-04T03:50:00Z", oldest_unpaid_at: "2026-12-04T02:52:00Z", oldest_unpaid_days: 1,
    },
  ],
  totals: { customers: 4, outstanding: 440, credit_limit: 1400, available: 730 },
};

/** Monday 30 Nov, 12:20 PM: the same moment as the board fixture. */
export const FIXTURE_DASHBOARD_RAW = {
  day: FIXTURE_BOARD_DAY,
  now: FIXTURE_BOARD_NOW,
  orders_today: 49,
  new: 2,
  preparing: 2,
  in_queue: 4,
  ready: 1,
  picked_up: 41,
  cancelled: 3,
  sales_today: 3405,
  collected_today: 3230,
  collected_by_method: [
    { method: "cash", amount: 1985 },
    { method: "gcash", amount: 760 },
    { method: "maya", amount: 405 },
    { method: "other", amount: 80 },
  ],
  charged_today: 270,
  credit_outstanding: 440,
  sold_out: { count: 2, names: ["Beef caldereta with rice", "Leche flan"] },
  avg_wait_minutes: 11.2,
};

export const FIXTURE_DASHBOARD = mapDashboard(FIXTURE_DASHBOARD_RAW);

export const FIXTURE_REPORTS: Record<ReportData["type"], ReportData> = {
  sales: { type: "sales", data: mapSales(FIXTURE_SALES_RAW) },
  "top-dishes": { type: "top-dishes", data: mapTopDishes(FIXTURE_TOP_DISHES_RAW) },
  orders: { type: "orders", data: mapOrders(FIXTURE_ORDERS_RAW) },
  payments: { type: "payments", data: mapPayments(FIXTURE_PAYMENTS_RAW) },
  credit: { type: "credit", data: mapCredit(FIXTURE_CREDIT_REPORT_RAW) },
};

/** An empty week, for the empty states. */
export const FIXTURE_EMPTY_REPORTS: Record<ReportData["type"], ReportData> = {
  sales: { type: "sales", data: mapSales({ from, to, days: [], totals: {} }) },
  "top-dishes": { type: "top-dishes", data: mapTopDishes({ from, to, dishes: [], totals: {} }) },
  orders: { type: "orders", data: mapOrders({ from, to, by_status: {}, placed_to_ready: {}, ready_to_picked_up: {}, cancellations: [], by_hour: [] }) },
  payments: { type: "payments", data: mapPayments({ from, to, rows: [], totals: {} }) },
  credit: { type: "credit", data: mapCredit({ as_of: FIXTURE_REPORT_NOW, rows: [], totals: {} }) },
};
