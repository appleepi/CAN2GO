/**
 * Who the app belongs to (D-108). Customers see the cafe's brand; CAN2GO is
 * the ordering system's name, shown in small type ("Order ahead with CAN2GO",
 * the footer, the staff side, receipts' thank-you line). The cafe's name in
 * the database (settings.canteen_name) is what tickets and receipts print;
 * these constants are the fallbacks and the app's metadata.
 */
export const BRAND = {
  /** the name on the logo and in the browser tab */
  name: "BBC Cafe",
  /** the business, as on its Facebook page */
  business: "BBC Cafeteria – CSU Main",
  tagline: "Brew. Bite. Connect.",
  place: "Caraga State University, Butuan City",
  /** the ordering system */
  system: "CAN2GO",
} as const;

/** The settings row's values when the database can't be reached. */
export const FALLBACK_CANTEEN = { canteenName: BRAND.business, pickupCounter: "Pickup counter" };
