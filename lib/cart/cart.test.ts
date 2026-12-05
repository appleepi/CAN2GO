import { describe, expect, it } from "vitest";
import type { MenuDish } from "@/lib/menu/types";
import {
  cartErrorMessage,
  changeNote,
  changeQty,
  EMPTY_CART,
  fromCentavos,
  itemCount,
  maxQtyFor,
  parseCart,
  previewTotal,
  reconcile,
  removeLine,
  setLine,
  toCentavos,
  type Cart,
} from "./cart";

const LIMITS = { maxLines: 15, maxQty: 10 };

const ids = new Map<string, string>();
/** A dish with a stable id per name. */
function dish(name: string, price: string, extra: Partial<MenuDish> = {}): MenuDish {
  if (!ids.has(name)) ids.set(name, `00000000-0000-4000-8000-${String(ids.size + 1).padStart(12, "0")}`);
  return {
    id: ids.get(name)!,
    categoryId: "00000000-0000-4000-8000-000000000001",
    categorySlug: "rice-meals",
    categoryName: "Rice meals",
    categoryIcon: "rice",
    name,
    description: null,
    price,
    photoUrl: null,
    thumbUrl: null,
    availability: "available",
    servingsLeft: null,
    isFeatured: false,
    ...extra,
  };
}

const adobo = dish("Chicken adobo with rice", "75.00");
const rice = dish("Extra rice", "15.00");
const tea = dish("Iced tea", "20.00");

function add(cart: Cart, d: MenuDish, qty = 1, note = ""): Cart {
  const r = setLine(cart, d, qty, note, LIMITS);
  if (!r.ok) throw new Error(r.error);
  return r.cart;
}

describe("setLine: one line per dish, within the limits (§5.3, BR-1)", () => {
  it("adds dishes and replaces a dish's line when it is set again", () => {
    let cart = add(EMPTY_CART, adobo, 1, "  more sauce ");
    cart = add(cart, rice, 2);
    expect(cart.lines.map((l) => [l.name, l.qty, l.note])).toEqual([
      ["Chicken adobo with rice", 1, "more sauce"],
      ["Extra rice", 2, ""],
    ]);
    cart = add(cart, adobo, 3, "");
    expect(cart.lines).toHaveLength(2);
    expect(cart.lines[0]).toMatchObject({ dishId: adobo.id, qty: 3, note: "" });
  });

  it("refuses sold-out dishes", () => {
    expect(setLine(EMPTY_CART, dish("Leche flan", "30.00", { availability: "sold_out" }), 1, "", LIMITS)).toEqual({ ok: false, error: "sold_out" });
  });

  it("allows 1 to 10 of a dish, and no more than the servings left when counted", () => {
    expect(setLine(EMPTY_CART, adobo, 0, "", LIMITS)).toEqual({ ok: false, error: "bad_quantity" });
    expect(setLine(EMPTY_CART, adobo, 11, "", LIMITS)).toEqual({ ok: false, error: "bad_quantity" });
    expect(setLine(EMPTY_CART, adobo, 1.5, "", LIMITS)).toEqual({ ok: false, error: "bad_quantity" });
    expect(setLine(EMPTY_CART, adobo, 10, "", LIMITS).ok).toBe(true);
    const sinigang = dish("Pork sinigang with rice", "85.00", { availability: "low", servingsLeft: 3 });
    expect(maxQtyFor(sinigang, LIMITS)).toBe(3);
    expect(setLine(EMPTY_CART, sinigang, 3, "", LIMITS).ok).toBe(true);
    expect(setLine(EMPTY_CART, sinigang, 4, "", LIMITS)).toEqual({ ok: false, error: "bad_quantity" });
    expect(maxQtyFor(dish("x", "1.00", { servingsLeft: 40 }), LIMITS)).toBe(10);
  });

  it("allows at most 15 different dishes", () => {
    let cart = EMPTY_CART;
    for (let i = 0; i < 15; i++) cart = add(cart, dish(`Dish ${"x".repeat(i + 1)}`, "10.00"));
    expect(cart.lines).toHaveLength(15);
    expect(setLine(cart, dish("One too many", "10.00"), 1, "", LIMITS)).toEqual({ ok: false, error: "too_many_lines" });
    // changing a dish that is already there is fine
    expect(setLine(cart, dish("Dish x", "10.00"), 2, "", LIMITS).ok).toBe(true);
  });

  it("keeps notes to 100 characters", () => {
    expect(setLine(EMPTY_CART, adobo, 1, "x".repeat(101), LIMITS)).toEqual({ ok: false, error: "note_too_long" });
    expect(setLine(EMPTY_CART, adobo, 1, "x".repeat(100), LIMITS).ok).toBe(true);
  });

  it("words every refusal", () => {
    expect(cartErrorMessage("sold_out", "Leche flan", 0, LIMITS)).toBe("Leche flan is sold out.");
    expect(cartErrorMessage("too_many_lines", "x", 10, LIMITS)).toMatch(/up to 15 different dishes/);
    expect(cartErrorMessage("bad_quantity", "x", 3, LIMITS)).toBe("You can order up to 3 of this dish.");
    expect(cartErrorMessage("note_too_long", "x", 3, LIMITS)).toMatch(/100 characters/);
  });
});

describe("editing lines", () => {
  it("changes quantities within 1..max, changes notes, removes lines and counts items", () => {
    let cart = add(add(EMPTY_CART, adobo), tea, 2);
    expect(itemCount(cart)).toBe(3);
    cart = changeQty(cart, adobo.id, 0, 10);
    expect(cart.lines[0].qty).toBe(1);
    cart = changeQty(cart, adobo.id, 99, 10);
    expect(cart.lines[0].qty).toBe(10);
    cart = changeNote(cart, tea.id, "y".repeat(150));
    expect(cart.lines[1].note).toHaveLength(100);
    cart = removeLine(cart, adobo.id);
    expect(cart.lines.map((l) => l.name)).toEqual(["Iced tea"]);
  });
});

describe("the preview total in whole centavos (§8.3 worked examples)", () => {
  it("parses and formats prices", () => {
    expect(toCentavos("75.00")).toBe(7500);
    expect(toCentavos("0.1")).toBe(10);
    expect(toCentavos("9999.99")).toBe(999999);
    expect(fromCentavos(11000)).toBe("110.00");
    expect(fromCentavos(5)).toBe("0.05");
    expect(() => toCentavos("1e3")).toThrow();
    expect(() => toCentavos("-1")).toThrow();
  });
  it("example 1: adobo + extra rice + iced tea = 110.00; example 2: 2 turon + water = 50.00", () => {
    expect(previewTotal([{ price: "75.00", qty: 1 }, { price: "15.00", qty: 1 }, { price: "20.00", qty: 1 }])).toBe("110.00");
    expect(previewTotal([{ price: "15.00", qty: 2 }, { price: "20.00", qty: 1 }])).toBe("50.00");
    expect(previewTotal([{ price: "0.10", qty: 1 }, { price: "0.20", qty: 1 }])).toBe("0.30");
    expect(previewTotal([])).toBe("0.00");
  });
});

describe("reconcile: re-checking the cart against today's menu (§5.3)", () => {
  it("marks sold-out, gone and too-many lines and takes the menu's current name and price", () => {
    const flan = dish("Leche flan", "30.00");
    const sinigang = dish("Pork sinigang with rice", "85.00");
    let cart = add(EMPTY_CART, adobo);
    cart = add(cart, flan);
    cart = add(cart, sinigang, 5);
    cart = add(cart, tea);
    const menu = [
      { ...adobo, price: "80.00" },
      { ...flan, availability: "sold_out" as const, servingsLeft: 0 },
      { ...sinigang, availability: "low" as const, servingsLeft: 2 },
    ];
    const checked = reconcile(cart, menu, LIMITS);
    expect(checked.map((l) => [l.name, l.state, l.price, l.currentPrice, l.maxQty])).toEqual([
      ["Chicken adobo with rice", "ok", "75.00", "80.00", 10],
      ["Leche flan", "sold_out", "30.00", "30.00", 0],
      ["Pork sinigang with rice", "too_many", "85.00", "85.00", 2],
      ["Iced tea", "gone", "20.00", "20.00", 0],
    ]);
  });
});

describe("parseCart: whatever is in storage becomes a valid cart or an empty one", () => {
  const good = { dishId: adobo.id, name: "Chicken adobo with rice", price: "75.00", qty: 2, note: "x" };
  it("reads a stored cart", () => {
    expect(parseCart(JSON.stringify({ lines: [good] }))).toEqual({ lines: [good] });
  });
  it("drops broken lines and duplicates, and never throws", () => {
    for (const raw of [null, "", "not json", "null", "[]", "{}", '{"lines": 3}']) {
      expect(parseCart(raw)).toEqual(EMPTY_CART);
    }
    const raw = JSON.stringify({
      lines: [
        good,
        { ...good }, // duplicate dish
        { ...good, dishId: "not-a-uuid" },
        { ...good, dishId: tea.id, price: "free" },
        { ...good, dishId: rice.id, qty: 0 },
        { ...good, dishId: dish("Turon", "15.00").id, qty: 1, note: 42 },
        "junk",
      ],
    });
    const cart = parseCart(raw);
    expect(cart.lines).toHaveLength(2);
    expect(cart.lines[1].note).toBe("");
  });
});
