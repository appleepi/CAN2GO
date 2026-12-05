/**
 * Menu fixtures for /dev/ui (development only). They mirror supabase/seed.sql
 * (a unit test keeps the names, prices and servings equal), so the screens
 * look like the seeded demo without a backend.
 */
import type { CartLine } from "@/lib/cart/cart";
import type { DishEdit, SettingsEdit, StaffCategory, StaffDish } from "@/lib/data/menu-staff";
import type { CanteenStatus, GlyphKey, MenuCategory, MenuData, MenuDish } from "@/lib/menu/types";

type SeedDish = [category: string, name: string, description: string, price: string, servings: number | null, featured: boolean];

const CATEGORIES: [slug: string, name: string, icon: GlyphKey][] = [
  ["breakfast", "Breakfast", "breakfast"],
  ["rice-meals", "Rice meals", "rice"],
  ["noodles", "Noodles", "noodles"],
  ["snacks", "Snacks", "snacks"],
  ["drinks", "Drinks", "drinks"],
  ["desserts", "Desserts", "desserts"],
  ["add-ons", "Add-ons", "addons"],
];

/** The 32 DEMO dishes of supabase/seed.sql, in the same order. */
export const SEED_DISHES: SeedDish[] = [
  ["breakfast", "Tapsilog", "Beef tapa, garlic rice and a fried egg.", "85.00", null, true],
  ["breakfast", "Longsilog", "Sweet pork longganisa, garlic rice and a fried egg.", "75.00", null, false],
  ["breakfast", "Tocilog", "Sweet cured pork, garlic rice and a fried egg.", "75.00", null, false],
  ["breakfast", "Hotsilog", "Hotdog, garlic rice and a fried egg.", "60.00", null, false],
  ["breakfast", "Champorado", "Chocolate rice porridge with a swirl of milk.", "35.00", null, false],
  ["rice-meals", "Chicken adobo with rice", "Chicken braised in soy sauce, vinegar and garlic.", "75.00", null, true],
  ["rice-meals", "Pork sinigang with rice", "Pork in sour tamarind soup with kangkong and radish.", "85.00", 3, false],
  ["rice-meals", "Beef caldereta with rice", "Beef stewed in tomato sauce with potatoes and carrots.", "95.00", 0, false],
  ["rice-meals", "Fried chicken with rice", "A crispy fried chicken leg with gravy.", "80.00", null, false],
  ["rice-meals", "Pork menudo with rice", "Pork and liver in tomato sauce with potatoes and raisins.", "75.00", null, false],
  ["rice-meals", "Chicken curry with rice", "Chicken in mild coconut curry with potatoes.", "75.00", null, false],
  ["rice-meals", "Bicol express with rice", "Pork in spicy coconut milk with chilies.", "80.00", null, false],
  ["rice-meals", "Pinakbet with rice", "Squash, eggplant, okra and string beans with shrimp paste.", "65.00", null, false],
  ["noodles", "Pancit canton", "Stir-fried egg noodles with pork and vegetables.", "45.00", null, true],
  ["noodles", "Pancit bihon", "Rice noodles with chicken, cabbage and carrots.", "45.00", null, false],
  ["noodles", "Lomi", "Thick egg noodles in a hearty soup with egg.", "55.00", null, false],
  ["noodles", "Spaghetti", "Sweet-style spaghetti with hotdog and cheese.", "50.00", null, false],
  ["snacks", "Turon", "Banana and jackfruit spring roll with caramel.", "15.00", null, false],
  ["snacks", "Banana cue", "Fried saba banana in caramelized sugar, on a stick.", "15.00", null, false],
  ["snacks", "Kwek-kwek", "Five quail eggs in orange batter, with spiced vinegar.", "20.00", null, false],
  ["snacks", "Siopao", "Steamed bun with pork asado filling.", "30.00", null, false],
  ["snacks", "Lumpiang shanghai", "Five pork spring rolls with sweet chili sauce.", "30.00", null, false],
  ["drinks", "Iced tea", "House-brewed, lightly sweet. 16 oz.", "20.00", null, false],
  ["drinks", "Sago't gulaman", "Brown sugar syrup with tapioca pearls and gulaman jelly.", "20.00", null, false],
  ["drinks", "Calamansi juice", "Fresh calamansi, served cold.", "20.00", null, false],
  ["drinks", "Hot coffee", "3-in-1 coffee, made with hot water.", "15.00", null, false],
  ["drinks", "Bottled water", "500 ml.", "20.00", null, false],
  ["desserts", "Leche flan", "Caramel custard, one slice.", "30.00", 8, false],
  ["desserts", "Halo-halo", "Shaved ice, milk, sweet beans, fruit and leche flan.", "55.00", null, true],
  ["desserts", "Buko pandan", "Young coconut and pandan jelly in sweet cream.", "35.00", null, false],
  ["add-ons", "Extra rice", "One cup of steamed rice.", "15.00", null, false],
  ["add-ons", "Fried egg", "Sunny side up.", "15.00", null, false],
];

const pad = (n: number) => String(n).padStart(3, "0");
const categoryUuid = (i: number) => `00000000-0000-4000-8000-000000001${pad(i)}`;
const dishUuid = (i: number) => `00000000-0000-4000-8000-000000002${pad(i)}`;

export const FIXTURE_CATEGORIES: MenuCategory[] = CATEGORIES.map(([slug, name, icon], i) => ({ id: categoryUuid(i), slug, name, icon }));

const LOW_THRESHOLD = 5;

export const FIXTURE_DISHES: MenuDish[] = SEED_DISHES.map(([slug, name, description, price, servings, featured], i) => {
  const category = FIXTURE_CATEGORIES.find((c) => c.slug === slug)!;
  return {
    id: dishUuid(i),
    categoryId: category.id,
    categorySlug: category.slug,
    categoryName: category.name,
    categoryIcon: category.icon,
    name,
    description,
    price,
    photoUrl: null,
    thumbUrl: null,
    availability: servings === 0 ? "sold_out" : servings !== null && servings <= LOW_THRESHOLD ? "low" : "available",
    servingsLeft: servings,
    isFeatured: featured,
  };
});

export const fixtureDish = (name: string) => FIXTURE_DISHES.find((d) => d.name === name)!;

/** Monday 30 Nov 2026, 11:30 AM in Manila. */
export const FIXTURE_STATUS_OPEN: CanteenStatus = {
  state: "open",
  now: "2026-11-30T03:30:00Z",
  closesAt: "2026-11-30T09:00:00Z",
};

export const FIXTURE_MENU: MenuData = {
  status: FIXTURE_STATUS_OPEN,
  info: {
    canteenName: "BBC Cafeteria – CSU Main",
    pickupCounter: "Pickup counter",
    limits: { maxLines: 15, maxQty: 10 },
    ordering: { slotMinutes: 15, leadMinutes: 15, maxActiveOrders: 3 },
    lowStockThreshold: LOW_THRESHOLD,
    privacyContact: "the canteen operator",
  },
  categories: FIXTURE_CATEGORIES,
  dishes: FIXTURE_DISHES,
};

/** The §7 flow 1 cart (adobo + extra rice + iced tea = ₱110.00), plus a dish that has sold out since. */
export const FIXTURE_CART_LINES: CartLine[] = [
  { dishId: fixtureDish("Chicken adobo with rice").id, name: "Chicken adobo with rice", price: "75.00", qty: 1, note: "More sauce, please" },
  { dishId: fixtureDish("Extra rice").id, name: "Extra rice", price: "15.00", qty: 1, note: "" },
  { dishId: fixtureDish("Iced tea").id, name: "Iced tea", price: "20.00", qty: 1, note: "" },
  { dishId: fixtureDish("Beef caldereta with rice").id, name: "Beef caldereta with rice", price: "95.00", qty: 1, note: "" },
];

// Staff screens --------------------------------------------------------------------

export const FIXTURE_STAFF_CATEGORIES: StaffCategory[] = FIXTURE_CATEGORIES.map((c, i) => ({
  id: c.id,
  name: c.name,
  slug: c.slug,
  icon: c.icon,
  sortOrder: (i + 1) * 10,
  isActive: true,
  dishCount: FIXTURE_DISHES.filter((d) => d.categoryId === c.id).length,
}));

export const FIXTURE_STAFF_DISHES: StaffDish[] = FIXTURE_DISHES.map((d) => ({
  id: d.id,
  categoryId: d.categoryId,
  categorySlug: d.categorySlug,
  categoryName: d.categoryName,
  categoryIcon: d.categoryIcon,
  categoryActive: true,
  name: d.name,
  price: d.price,
  thumbUrl: null,
  isAvailable: true,
  servingsLeft: d.servingsLeft,
  availability: d.availability,
  isFeatured: d.isFeatured,
  // one hidden dish, to show the "Hidden from the menu" note
  isActive: d.name !== "Pinakbet with rice",
}));

// Halo-halo switched off by staff: sold out with the switch
const halo = FIXTURE_STAFF_DISHES.find((d) => d.name === "Halo-halo")!;
halo.isAvailable = false;
halo.availability = "sold_out";

export const FIXTURE_DISH_EDIT: DishEdit = {
  id: fixtureDish("Chicken adobo with rice").id,
  categoryId: fixtureDish("Chicken adobo with rice").categoryId,
  name: "Chicken adobo with rice",
  description: "Chicken braised in soy sauce, vinegar and garlic.",
  price: "75.00",
  photoPath: null,
  thumbPath: null,
  photoUrl: null,
  isFeatured: true,
  isActive: true,
  sortOrder: 10,
};

/** The §5.9 DEMO settings. */
export const FIXTURE_SETTINGS: SettingsEdit = {
  canteenName: "BBC Cafeteria – CSU Main",
  pickupCounter: "Pickup counter",
  openDays: [1, 2, 3, 4, 5, 6],
  openTime: "07:00",
  closeTime: "17:00",
  orderingPaused: false,
  pauseMessage: null,
  maxActiveOrders: 3,
  maxLinesPerOrder: 15,
  maxQtyPerDish: 10,
  pickupSlotMinutes: 15,
  minLeadMinutes: 15,
  lowStockThreshold: 5,
  defaultCreditLimit: "0.00",
  privacyContact: "the canteen operator",
};

/** What menu_list(search, category) would return for the fixtures (same rules: ILIKE on name + description). */
export function fixtureMenuList(search: string, category: string): MenuDish[] {
  const q = search.trim().toLowerCase();
  return FIXTURE_DISHES.filter(
    (d) => (!category || d.categorySlug === category) && (!q || `${d.name} ${d.description ?? ""}`.toLowerCase().includes(q)),
  );
}
