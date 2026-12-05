/**
 * Order fixtures for /dev/ui (development only): the §7 flow 1 order
 * (Chicken adobo with rice + Extra rice + Iced tea = ₱110.00) in each status,
 * a My orders list and a staff customer's orders. DEMO prices from the seed.
 */
import { UNPAID, type CustomerOrderRow, type MyOrder, type OrderLine } from "@/lib/orders/types";
import type { OrderStatus } from "@/lib/orders/status";
import { fixtureDish } from "./menu";

/** Order lines for fixtures, with the DEMO prices of the seed. */
export function fixtureLines(items: [name: string, qty: number, note?: string][], prefix = "31"): OrderLine[] {
  return items.map(([name, qty, note], i) => {
    const dish = fixtureDish(name);
    const cents = Math.round(Number(dish.price) * 100) * qty;
    return {
      id: `00000000-0000-4000-8000-0000000${prefix.padStart(3, "0")}${String(i).padStart(2, "0")}`,
      dishId: dish.id,
      name,
      unitPrice: dish.price,
      quantity: qty,
      lineTotal: (cents / 100).toFixed(2),
      note: note ?? null,
    };
  });
}

const lines = (items: [name: string, qty: number, note?: string][]) => fixtureLines(items);

const FLOW_1 = lines([
  ["Chicken adobo with rice", 1, "More sauce, please"],
  ["Extra rice", 1],
  ["Iced tea", 1],
]);

/** Monday 30 Nov 2026 (Manila): placed 11:52, preparing 11:58, ready 12:09, picked up 12:14. */
const BASE: MyOrder = {
  id: "00000000-0000-4000-8000-000000003001",
  code: "C2G-H4TW9P",
  orderDay: "2026-11-30",
  pickupNo: 47,
  status: "pending",
  pickupAt: "2026-11-30T04:15:00Z",
  paymentPreference: "counter",
  note: "I'll be at the counter by 12:15.",
  total: "110.00",
  placedAt: "2026-11-30T03:52:00Z",
  acceptedAt: null,
  readyAt: null,
  completedAt: null,
  cancelledAt: null,
  cancelReason: null,
  cancelNote: null,
  updatedAt: "2026-11-30T03:52:00Z",
  payment: UNPAID,
  lines: FLOW_1,
};

/** The flow 1 order as it looks in each status. */
export function fixtureOrder(status: OrderStatus): MyOrder {
  switch (status) {
    case "pending":
      return BASE;
    case "processing":
      return { ...BASE, status, acceptedAt: "2026-11-30T03:58:00Z", updatedAt: "2026-11-30T03:58:00Z" };
    case "ready":
      return { ...BASE, status, acceptedAt: "2026-11-30T03:58:00Z", readyAt: "2026-11-30T04:09:00Z", updatedAt: "2026-11-30T04:09:00Z" };
    case "completed":
      return {
        ...BASE,
        status,
        acceptedAt: "2026-11-30T03:58:00Z",
        readyAt: "2026-11-30T04:09:00Z",
        completedAt: "2026-11-30T04:14:00Z",
        updatedAt: "2026-11-30T04:14:00Z",
        payment: { status: "paid", method: "cash" },
      };
    case "cancelled":
      return {
        ...BASE,
        status,
        acceptedAt: "2026-11-30T03:58:00Z",
        cancelledAt: "2026-11-30T04:01:00Z",
        cancelReason: "sold_out",
        updatedAt: "2026-11-30T04:01:00Z",
      };
  }
}

export const FIXTURE_CANTEEN = { canteenName: "BBC Cafeteria – CSU Main", pickupCounter: "Pickup counter" };

/** My orders: two in progress (one Ready), and past orders picked up or cancelled. */
export const FIXTURE_MY_ORDERS: MyOrder[] = [
  {
    ...BASE,
    id: "00000000-0000-4000-8000-000000003002",
    code: "C2G-7KQ2MD",
    pickupNo: 48,
    pickupAt: null,
    note: null,
    total: "50.00",
    placedAt: "2026-11-30T04:02:00Z",
    updatedAt: "2026-11-30T04:02:00Z",
    lines: lines([
      ["Turon", 2],
      ["Bottled water", 1],
    ]),
  },
  fixtureOrder("ready"),
  {
    ...fixtureOrder("completed"),
    id: "00000000-0000-4000-8000-000000003003",
    code: "C2G-WB6Y2K",
    orderDay: "2026-11-27",
    pickupNo: 31,
    placedAt: "2026-11-27T04:40:00Z",
    total: "85.00",
    lines: lines([["Tapsilog", 1]]),
  },
  {
    ...fixtureOrder("cancelled"),
    id: "00000000-0000-4000-8000-000000003004",
    code: "C2G-9MFZ4A",
    orderDay: "2026-11-26",
    pickupNo: 12,
    placedAt: "2026-11-26T01:15:00Z",
    total: "95.00",
    lines: lines([["Beef caldereta with rice", 1]]),
  },
  {
    ...fixtureOrder("completed"),
    id: "00000000-0000-4000-8000-000000003005",
    code: "C2G-3RNX8E",
    orderDay: "2026-11-25",
    pickupNo: 56,
    placedAt: "2026-11-25T05:05:00Z",
    total: "110.00",
  },
];

/** The pinned ticket on the menu: the customer's orders in progress. */
export const FIXTURE_ACTIVE_ORDERS = FIXTURE_MY_ORDERS.filter((o) => o.status === "pending" || o.status === "processing" || o.status === "ready");

/** A staff customer page's orders (newest first). */
export const FIXTURE_CUSTOMER_ORDERS: CustomerOrderRow[] = FIXTURE_MY_ORDERS.map((o) => ({
  code: o.code,
  orderDay: o.orderDay,
  pickupNo: o.pickupNo,
  status: o.status,
  total: o.total,
  placedAt: o.placedAt,
}));
