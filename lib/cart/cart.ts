/**
 * The cart on the device (§5.3), as pure functions: one line per dish with a
 * quantity and a note, within the limits from settings (DEMO: 15 lines, 10 of
 * each dish). Sold-out dishes can't be added (BR-1).
 *
 * The cart keeps a copy of each dish's name and price only to show a PREVIEW.
 * The real prices, availability and total are decided in SQL when the order
 * is placed (place_order, Phase 3), and /cart re-checks every line against the
 * current menu first (reconcile).
 */
import type { CartLimits, MenuDish } from "@/lib/menu/types";

export const NOTE_MAX = 100;

export type CartLine = {
  dishId: string;
  /** shown until the menu is re-checked */
  name: string;
  /** numeric(10,2) as a string, from the menu when the line was added */
  price: string;
  qty: number;
  note: string;
};

export type Cart = { lines: CartLine[] };

export const EMPTY_CART: Cart = { lines: [] };

export type CartError = "sold_out" | "too_many_lines" | "bad_quantity" | "note_too_long";

export type CartResult = { ok: true; cart: Cart } | { ok: false; error: CartError };

/** The most of one dish that can go in the cart: the limit, or the servings left when counted. */
export function maxQtyFor(dish: Pick<MenuDish, "servingsLeft">, limits: CartLimits): number {
  return dish.servingsLeft === null ? limits.maxQty : Math.max(0, Math.min(limits.maxQty, dish.servingsLeft));
}

/**
 * Puts a dish in the cart with this quantity and note, replacing its line if
 * it is already there (the dish sheet shows the current line when reopened).
 */
export function setLine(
  cart: Cart,
  dish: Pick<MenuDish, "id" | "name" | "price" | "availability" | "servingsLeft">,
  qty: number,
  note: string,
  limits: CartLimits,
): CartResult {
  if (dish.availability === "sold_out") return { ok: false, error: "sold_out" };
  if (!Number.isInteger(qty) || qty < 1 || qty > maxQtyFor(dish, limits)) return { ok: false, error: "bad_quantity" };
  const cleanNote = note.trim();
  if (cleanNote.length > NOTE_MAX) return { ok: false, error: "note_too_long" };

  const line: CartLine = { dishId: dish.id, name: dish.name, price: dish.price, qty, note: cleanNote };
  const index = cart.lines.findIndex((l) => l.dishId === dish.id);
  if (index >= 0) {
    const lines = cart.lines.slice();
    lines[index] = line;
    return { ok: true, cart: { lines } };
  }
  if (cart.lines.length >= limits.maxLines) return { ok: false, error: "too_many_lines" };
  return { ok: true, cart: { lines: [...cart.lines, line] } };
}

export function removeLine(cart: Cart, dishId: string): Cart {
  return { lines: cart.lines.filter((l) => l.dishId !== dishId) };
}

/** Changes a line's quantity, kept between 1 and `max`. */
export function changeQty(cart: Cart, dishId: string, qty: number, max: number): Cart {
  const clamped = Math.max(1, Math.min(max, Math.round(qty)));
  return { lines: cart.lines.map((l) => (l.dishId === dishId ? { ...l, qty: clamped } : l)) };
}

export function changeNote(cart: Cart, dishId: string, note: string): Cart {
  return { lines: cart.lines.map((l) => (l.dishId === dishId ? { ...l, note: note.slice(0, NOTE_MAX) } : l)) };
}

/** How many dishes are in the cart (the bar's "View order (n)"). */
export function itemCount(cart: Cart): number {
  return cart.lines.reduce((sum, l) => sum + l.qty, 0);
}

// Money for the PREVIEW only: whole centavos, so 0.1 + 0.2 never shows up.

/** "75.00" -> 7500. */
export function toCentavos(price: string): number {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(price)) throw new Error(`Not a price: ${price}`);
  const [pesos, cents = ""] = price.split(".");
  return Number(pesos) * 100 + Number(cents.padEnd(2, "0"));
}

/** 11000 -> "110.00". */
export function fromCentavos(centavos: number): string {
  return `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, "0")}`;
}

/** Σ price × quantity, as "110.00". */
export function previewTotal(lines: { price: string; qty: number }[]): string {
  return fromCentavos(lines.reduce((sum, l) => sum + toCentavos(l.price) * l.qty, 0));
}

// Re-checking the cart against the current menu ----------------------------------

export type CheckedLine = CartLine & {
  /** ok | sold_out (still on the menu) | gone (hidden or removed) | too_many (more than the servings left) */
  state: "ok" | "sold_out" | "gone" | "too_many";
  /** the price on the menu now (or the stored one when the dish is gone) */
  currentPrice: string;
  /** the most that can be ordered now */
  maxQty: number;
};

/** Marks each line against the current menu: sold out, no longer on the menu, or too many. */
export function reconcile(cart: Cart, dishes: MenuDish[], limits: CartLimits): CheckedLine[] {
  const byId = new Map(dishes.map((d) => [d.id, d]));
  return cart.lines.map((line) => {
    const dish = byId.get(line.dishId);
    if (!dish) return { ...line, state: "gone", currentPrice: line.price, maxQty: 0 };
    const maxQty = maxQtyFor(dish, limits);
    const state = dish.availability === "sold_out" ? "sold_out" : line.qty > maxQty ? "too_many" : "ok";
    return { ...line, name: dish.name, state, currentPrice: dish.price, maxQty };
  });
}

// Reading what was stored ----------------------------------------------------------

/**
 * Turns whatever is in browser storage back into a cart, dropping anything
 * that doesn't look like a cart line (old versions, edits by hand). Never throws.
 */
export function parseCart(raw: string | null): Cart {
  if (!raw) return EMPTY_CART;
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== "object" || !Array.isArray((data as Cart).lines)) return EMPTY_CART;
    const seen = new Set<string>();
    const lines: CartLine[] = [];
    for (const l of (data as { lines: unknown[] }).lines) {
      if (!l || typeof l !== "object") continue;
      const { dishId, name, price, qty, note } = l as Record<string, unknown>;
      if (typeof dishId !== "string" || !/^[0-9a-f-]{36}$/i.test(dishId) || seen.has(dishId)) continue;
      if (typeof name !== "string" || typeof price !== "string" || !/^\d{1,8}(\.\d{1,2})?$/.test(price)) continue;
      if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > 99) continue;
      seen.add(dishId);
      lines.push({ dishId, name: name.slice(0, 60), price, qty, note: typeof note === "string" ? note.slice(0, NOTE_MAX) : "" });
    }
    return lines.length ? { lines } : EMPTY_CART;
  } catch {
    return EMPTY_CART;
  }
}

/** What to tell the customer when a dish can't go in the cart. */
export function cartErrorMessage(error: CartError, dishName: string, maxQty: number, limits: CartLimits): string {
  switch (error) {
    case "sold_out":
      return `${dishName} is sold out.`;
    case "too_many_lines":
      return `An order can have up to ${limits.maxLines} different dishes. Remove one to add this.`;
    case "bad_quantity":
      return `You can order up to ${maxQty} of this dish.`;
    case "note_too_long":
      return `Keep the note to ${NOTE_MAX} characters.`;
  }
}
