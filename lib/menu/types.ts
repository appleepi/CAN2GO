/**
 * Plain data shapes for the menu (§5.2) and the canteen settings (§5.9).
 * lib/data/menu.ts makes them from the rows of menu_list(), menu_categories(),
 * canteen_status() and canteen_info(); the components take them as props, so
 * /dev/ui can feed them fixtures.
 */

/** The glyph keys a category can have (the CHECK on categories.icon). */
export const GLYPH_KEYS = ["breakfast", "rice", "noodles", "snacks", "drinks", "desserts", "addons", "general"] as const;
export type GlyphKey = (typeof GLYPH_KEYS)[number];

/** available | low ("Only N left") | sold_out, decided by dish_availability() in SQL. */
export type AvailabilityState = "available" | "low" | "sold_out";

export type MenuCategory = {
  id: string;
  slug: string;
  name: string;
  icon: GlyphKey;
};

/** One dish as anyone may see it (the public columns of menu_list()). */
export type MenuDish = {
  id: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  categoryIcon: GlyphKey;
  name: string;
  description: string | null;
  /** numeric(10,2) as a string, e.g. "75.00" */
  price: string;
  /** public URLs of the 960 px photo and the 320 px thumbnail, or null */
  photoUrl: string | null;
  thumbUrl: string | null;
  availability: AvailabilityState;
  /** only when servings are counted */
  servingsLeft: number | null;
  isFeatured: boolean;
};

/** canteen_status(): ISO times. */
export type CanteenStatus =
  | { state: "open"; now: string; closesAt: string }
  | { state: "closed"; now: string; opensAt: string | null }
  | { state: "paused"; now: string; message: string | null };

/** The cart's limits (settings, §5.3). */
export type CartLimits = { maxLines: number; maxQty: number };

/** The checkout's settings (§5.3, §5.9): pickup slots, lead time, orders in progress. */
export type OrderingSettings = { slotMinutes: number; leadMinutes: number; maxActiveOrders: number };

/** canteen_info(): the settings anyone may read. */
export type CanteenInfo = {
  canteenName: string;
  pickupCounter: string;
  limits: CartLimits;
  ordering: OrderingSettings;
  lowStockThreshold: number;
  privacyContact: string;
};

/** Everything the menu page needs. */
export type MenuData = {
  status: CanteenStatus;
  info: CanteenInfo;
  categories: MenuCategory[];
  dishes: MenuDish[];
};

/** The §5.9 DEMO limits, used when the settings can't be read (the server decides at checkout anyway). */
export const DEMO_LIMITS: CartLimits = { maxLines: 15, maxQty: 10 };

/** The §5.9 DEMO pickup settings. */
export const DEMO_ORDERING: OrderingSettings = { slotMinutes: 15, leadMinutes: 15, maxActiveOrders: 3 };
