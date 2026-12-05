/**
 * Fixture data for the /dev/ui gallery (development only). DEMO values from
 * plan §5.9 and §8.3; nothing here reaches production pages.
 */
import type { MenuRowDish } from "@/components/menu/menu-row";
import type { TicketProps } from "@/components/order/ticket";
import { CANCEL_REASON_LABEL } from "@/lib/orders/status";
import { fixtureDish } from "./menu";

const CANTEEN = { canteenName: "BBC Cafeteria – CSU Main", pickupCounter: "Pickup counter" };

export const FIXTURE_TICKETS: TicketProps[] = [
  { ...CANTEEN, pickupNo: 48, code: "C2G-7KQ2MD", status: "pending", pickupTime: "As soon as possible" },
  { ...CANTEEN, pickupNo: 47, code: "C2G-H4TW9P", status: "processing", pickupTime: "Later today, 12:15 PM" },
  { ...CANTEEN, pickupNo: 46, code: "C2G-3RNX8E", status: "ready", pickupTime: "As soon as possible" },
  { ...CANTEEN, pickupNo: 44, code: "C2G-WB6Y2K", status: "completed" },
  { ...CANTEEN, pickupNo: 43, code: "C2G-9MFZ4A", status: "cancelled", cancelReason: CANCEL_REASON_LABEL.sold_out },
];

/** Available, "Only 3 left", sold out and a snack, from the seed-like fixtures. */
export const FIXTURE_MENU_ROWS: MenuRowDish[] = ["Chicken adobo with rice", "Pork sinigang with rice", "Beef caldereta with rice", "Turon"].map(fixtureDish);

export const FIXTURE_CART = { count: 3, total: "110.00" };
