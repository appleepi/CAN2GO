/**
 * Board, staff order and notification fixtures for /dev/ui (development
 * only). Monday 30 Nov 2026, 12:20 PM in Manila, the seed's day in miniature:
 * three orders picked up and paid (cash ₱200 for ₱110, GCash, Maya), one
 * cancelled, one Ready and unpaid (§7 flow 2: ₱110), two Preparing (one paid
 * in advance) and two Placed (one just arrived). DEMO prices from the seed.
 */
import type { AppNotification } from "@/lib/notifications/live";
import type { OrderStatus } from "@/lib/orders/status";
import { UNPAID, type PaymentState, type StaffOrder, type StaffOrderDetail } from "@/lib/orders/types";
import { fixtureLines } from "./orders";

export const FIXTURE_BOARD_DAY = "2026-11-30";
/** 12:20 PM in Manila */
export const FIXTURE_BOARD_NOW = "2026-11-30T04:20:00Z";

const NOW = Date.parse(FIXTURE_BOARD_NOW);
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const at = (minutesFromNow: number) => new Date(NOW + minutesFromNow * 60_000).toISOString();

type Spec = {
  no: number;
  code: string;
  name: string;
  status: OrderStatus;
  items: [string, number, string?][];
  placed: number;
  accepted?: number;
  ready?: number;
  done?: number;
  pickupIn?: number;
  payment?: PaymentState;
  note?: string;
  cancel?: StaffOrder["cancelReason"];
};

function order(s: Spec): StaffOrder {
  const lines = fixtureLines(s.items, String(400 + s.no));
  const cents = lines.reduce((sum, l) => sum + Math.round(Number(l.lineTotal) * 100), 0);
  const last = s.done ?? s.ready ?? s.accepted ?? s.placed;
  return {
    id: `00000000-0000-4000-8000-000000004${String(s.no).padStart(3, "0")}`,
    code: s.code,
    orderDay: FIXTURE_BOARD_DAY,
    pickupNo: s.no,
    status: s.status,
    pickupAt: s.pickupIn === undefined ? null : at(s.pickupIn),
    paymentPreference: "counter",
    note: s.note ?? null,
    total: (cents / 100).toFixed(2),
    placedAt: ago(s.placed),
    acceptedAt: s.accepted === undefined ? null : ago(s.accepted),
    readyAt: s.ready === undefined ? null : ago(s.ready),
    completedAt: s.status === "completed" && s.done !== undefined ? ago(s.done) : null,
    cancelledAt: s.status === "cancelled" && s.done !== undefined ? ago(s.done) : null,
    cancelReason: s.cancel ?? null,
    cancelNote: null,
    updatedAt: ago(last),
    payment: s.payment ?? UNPAID,
    lines,
    customerId: `00000000-0000-4000-8000-00000000c${String(s.no).padStart(3, "0")}`,
    customerName: s.name,
  };
}

export const FIXTURE_BOARD_ORDERS: StaffOrder[] = [
  order({ no: 41, code: "C2G-4HKQ7M", name: "Hector Lim", status: "completed", placed: 95, accepted: 92, ready: 80, done: 76,
    items: [["Chicken adobo with rice", 1], ["Extra rice", 1], ["Iced tea", 1]], payment: { status: "paid", method: "cash" } }),
  order({ no: 42, code: "C2G-9TWXRB", name: "Iris Navarro", status: "completed", placed: 70, accepted: 66, ready: 55, done: 50,
    items: [["Tapsilog", 1], ["Bottled water", 1]], payment: { status: "paid", method: "gcash" } }),
  order({ no: 43, code: "C2G-M3PZ8D", name: "Jun Dela Cruz", status: "completed", placed: 48, accepted: 45, ready: 36, done: 33,
    items: [["Pancit canton", 1], ["Turon", 2]], payment: { status: "paid", method: "maya" } }),
  order({ no: 44, code: "C2G-B6NV2Q", name: "Carla Santos", status: "cancelled", placed: 34, done: 30, cancel: "sold_out",
    items: [["Beef caldereta with rice", 1], ["Iced tea", 1]] }),
  order({ no: 45, code: "C2G-H4TW9P", name: "Ben Tan", status: "ready", placed: 22, accepted: 18, ready: 3,
    items: [["Chicken adobo with rice", 1, "More sauce, please"], ["Extra rice", 1], ["Iced tea", 1]] }),
  order({ no: 46, code: "C2G-K8RD3F", name: "Dino Mercado", status: "processing", placed: 14, accepted: 9,
    items: [["Pancit canton", 2, "No onions on one"], ["Lumpiang shanghai", 1], ["Sago't gulaman", 2]], note: "For two people, please pack separately." }),
  order({ no: 47, code: "C2G-7YQ2NE", name: "Ella Bautista", status: "processing", placed: 11, accepted: 6, pickupIn: 25,
    items: [["Pork sinigang with rice", 1], ["Extra rice", 1]], payment: { status: "paid", method: "cash" } }),
  order({ no: 48, code: "C2G-7KQ2MD", name: "Ana Reyes", status: "pending", placed: 4,
    items: [["Tapsilog", 1], ["Hot coffee", 1]] }),
  order({ no: 49, code: "C2G-ZP5WJC", name: "Gina Ramos", status: "pending", placed: 1, pickupIn: 40,
    items: [["Turon", 2], ["Bottled water", 1]] }),
];

export function fixtureBoardOrder(no: number): StaffOrder {
  const o = FIXTURE_BOARD_ORDERS.find((x) => x.pickupNo === no);
  if (!o) throw new Error(`no fixture order #${no}`);
  return o;
}

/** The order that arrived while the board was open. */
export const FIXTURE_NEW_ORDER_ID = fixtureBoardOrder(49).id;

/** /staff/orders: today's orders plus a few from last week, newest first. */
export const FIXTURE_ORDER_SEARCH: StaffOrder[] = [
  ...FIXTURE_BOARD_ORDERS.slice().reverse(),
  {
    ...order({ no: 31, code: "C2G-WB6Y2K", name: "Ana Reyes", status: "completed", placed: 0, items: [["Tapsilog", 1]], payment: { status: "paid", method: "gcash" } }),
    orderDay: "2026-11-27",
    placedAt: "2026-11-27T04:40:00Z",
    completedAt: "2026-11-27T04:58:00Z",
  },
  {
    ...order({ no: 12, code: "C2G-9MFZ4A", name: "Ana Reyes", status: "cancelled", placed: 0, cancel: "customer_request", items: [["Beef caldereta with rice", 1]] }),
    orderDay: "2026-11-26",
    placedAt: "2026-11-26T01:15:00Z",
    cancelledAt: "2026-11-26T01:17:00Z",
  },
];

/** /staff/orders/[code]: #047, Preparing, paid in advance in cash. */
export const FIXTURE_ORDER_DETAIL: StaffOrderDetail = {
  ...fixtureBoardOrder(47),
  acceptedByName: "Kent Cruz",
  completedByName: null,
  cancelledByName: null,
  cancelledByCustomer: false,
  payments: [
    {
      id: "00000000-0000-4000-8000-000000004701",
      kind: "order_payment",
      method: "cash",
      referenceNo: null,
      amount: "100.00",
      cashReceived: "100.00",
      changeDue: "0.00",
      recordedByName: "Kent Cruz",
      recordedAt: ago(10),
      note: "Paid at the counter when ordering.",
      voidedAt: null,
      voidReason: null,
      canVoid: true,
    },
  ],
};

/** /staff/orders/[code]: #041, picked up, cash ₱200 for ₱110 (change ₱90.00). */
export const FIXTURE_ORDER_DETAIL_DONE: StaffOrderDetail = {
  ...fixtureBoardOrder(41),
  acceptedByName: "Kent Cruz",
  completedByName: "Rosa Lim",
  cancelledByName: null,
  cancelledByCustomer: false,
  payments: [
    {
      id: "00000000-0000-4000-8000-000000004101",
      kind: "order_payment",
      method: "cash",
      referenceNo: null,
      amount: "110.00",
      cashReceived: "200.00",
      changeDue: "90.00",
      recordedByName: "Rosa Lim",
      recordedAt: ago(76),
      note: null,
      voidedAt: null,
      voidReason: null,
      canVoid: true,
    },
  ],
};

// Customer notifications (Ana) -------------------------------------------------------------------

function note(id: number, kind: AppNotification["kind"], title: string, body: string, minutesAgo: number, read: boolean, orderCode: string | null = "C2G-H4TW9P"): AppNotification {
  return {
    id: `00000000-0000-4000-8000-000000005${String(id).padStart(3, "0")}`,
    kind,
    title,
    body,
    orderCode,
    readAt: read ? ago(minutesAgo - 1) : null,
    createdAt: ago(minutesAgo),
  };
}

/** Newest first, as /notifications lists them: two unread. */
export const FIXTURE_NOTIFICATIONS: AppNotification[] = [
  note(5, "order_ready", "#047 is ready", "Show #047 at the pickup counter.", 1, false),
  note(4, "order_preparing", "Preparing #047", "The kitchen has started your order.", 12, false),
  note(3, "order_placed", "Order #047 placed", "We'll tell you when it's ready.", 18, true),
  note(2, "order_picked_up", "Picked up", "Thanks for ordering with CAN2GO.", 60 * 24 * 3, true, "C2G-WB6Y2K"),
  note(1, "order_cancelled", "#012 was cancelled", "Reason: Customer asked.", 60 * 24 * 4, true, "C2G-9MFZ4A"),
];

/** The pop-up when "#047 is ready" arrives while the app is open. */
export const FIXTURE_READY_TOAST: AppNotification = FIXTURE_NOTIFICATIONS[0];
