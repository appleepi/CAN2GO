/**
 * Component tests for the menu and the cart (FR-01, BR-1; §5.2, §5.3),
 * rendered to HTML with react-dom/server (no browser needed). Sold-out dishes
 * show but can't be added; "Only N left" appears for low dishes; the list is
 * grouped by category; empty categories and searches say so; the cart marks
 * sold-out lines and blocks checkout.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CartContents } from "@/components/order/cart-view";
import { FIXTURE_CART_LINES, FIXTURE_CATEGORIES, FIXTURE_DISHES, FIXTURE_MENU, fixtureDish } from "@/lib/fixtures/menu";
import { DishSheet } from "./dish-sheet";
import { MenuBoard } from "./menu-board";
import { MenuRow } from "./menu-row";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("next/link", () => ({
  // a plain <a>; Link's own props (scroll) are dropped
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; scroll?: boolean }) => {
    delete rest.scroll;
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  },
}));

const LIMITS = FIXTURE_MENU.info.limits;

/** HTML without tags, for reading the text. */
const text = (markup: string) => markup.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
const count = (markup: string, needle: string) => markup.split(needle).length - 1;
/** The text of every element that has this data-testid. */
function byTestId(markup: string, id: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<(\\w+)[^>]*data-testid="${id}"[^>]*>`, "g");
  for (const m of markup.matchAll(re)) {
    const tag = m[1];
    const start = m.index! + m[0].length;
    // the matching close tag, counting nested tags of the same name
    let depth = 1;
    let i = start;
    const tagRe = new RegExp(`<(/?)${tag}\\b[^>]*>`, "g");
    tagRe.lastIndex = start;
    let t: RegExpExecArray | null;
    while (depth > 0 && (t = tagRe.exec(markup))) {
      depth += t[1] ? -1 : 1;
      i = t.index;
    }
    out.push(text(markup.slice(start, i)));
  }
  return out;
}

describe("MenuRow", () => {
  it("shows an available dish with its price and the add sign", () => {
    const row = renderToStaticMarkup(<MenuRow dish={fixtureDish("Chicken adobo with rice")} />);
    expect(row).toContain('data-availability="available"');
    expect(text(row)).toContain("₱75.00");
    expect(row).toContain("bg-ink text-white"); // the "+" (ink, D-108: red is for the order bar)
    expect(byTestId(row, "availability")).toEqual([]);
  });

  it("shows Only 3 left for a low dish", () => {
    const row = renderToStaticMarkup(<MenuRow dish={fixtureDish("Pork sinigang with rice")} />);
    expect(byTestId(row, "availability")).toEqual(["Only 3 left"]);
  });

  it("greys a sold-out dish and leaves out the add sign", () => {
    const row = renderToStaticMarkup(<MenuRow dish={fixtureDish("Beef caldereta with rice")} />);
    expect(row).toContain('data-availability="sold_out"');
    expect(byTestId(row, "availability")).toEqual(["Sold out"]);
    expect(row).not.toContain("bg-ink text-white");
    expect(row).toContain('<span class="font-semibold text-muted">Beef caldereta with rice</span>');
  });
});

describe("MenuBoard", () => {
  const board = (props: Partial<Parameters<typeof MenuBoard>[0]> = {}) =>
    renderToStaticMarkup(
      <MenuBoard categories={FIXTURE_CATEGORIES} dishes={FIXTURE_DISHES} limits={LIMITS} search="" category="" live={false} {...props} />,
    );

  it("lists every dish, grouped by category in order, with today's specials first", () => {
    const page = board();
    // each heading carries its category glyph once, on a coloured badge before the name (D-106, D-107)
    const headings = [...page.matchAll(/<h2 id="cat-[^"]+"[^>]*>(?:<span[^>]*><svg[\s\S]*?<\/svg><\/span>)?([^<]+)<\/h2>/g)].map((m) => m[1]);
    expect(headings).toEqual(["Breakfast", "Rice meals", "Noodles", "Snacks", "Drinks", "Desserts", "Add-ons"]);
    expect(count(page, 'data-testid="menu-row"')).toBe(32);
    const riceMeals = byTestId(page, "menu-category")[1];
    expect(riceMeals.startsWith("Rice meals")).toBe(true);
    expect(riceMeals).toContain("Pinakbet with rice");
    expect(riceMeals).not.toContain("Tapsilog");
    const specials = byTestId(page, "specials")[0];
    expect(["Tapsilog", "Chicken adobo with rice", "Pancit canton", "Halo-halo"].every((n) => specials.includes(n))).toBe(true);
    // the seed has one "Only N left" and one sold-out dish
    expect(byTestId(page, "availability").sort()).toEqual(["Only 3 left", "Sold out"]);
    expect(page.indexOf("Today&#x27;s specials")).toBeLessThan(page.indexOf('id="cat-breakfast"'));
  });

  it("marks the selected category chip and hides the specials while filtering", () => {
    const desserts = FIXTURE_DISHES.filter((d) => d.categorySlug === "desserts");
    const page = board({ category: "desserts", dishes: desserts });
    expect(page).toMatch(/aria-current="page"[^>]*>(<svg[\s\S]*?<\/svg>)?Desserts<\/a>/);
    expect(page).not.toContain('data-testid="specials"');
    expect(count(page, 'data-testid="menu-category"')).toBe(1);
    expect(count(page, 'data-testid="menu-row"')).toBe(3);
  });

  it('says "Nothing in this category today." for an empty category', () => {
    expect(text(board({ category: "desserts", dishes: [] }))).toContain("Nothing in this category today.");
  });

  it("says when a search finds nothing, and keeps the search in the box", () => {
    const page = board({ search: "pizza", dishes: [] });
    expect(byTestId(page, "no-results")[0]).toContain("No dishes match “pizza”.");
    expect(page).toMatch(/name="q"[^>]*value="pizza"/);
    expect(text(page)).not.toContain("Nothing in this category today.");
  });
});

describe("DishSheet", () => {
  const sheet = (name: string) =>
    renderToStaticMarkup(
      <DishSheet dish={fixtureDish(name)} cart={{ lines: [] }} limits={LIMITS} onCartChange={() => undefined} onClose={() => undefined} />,
    );

  it("offers a quantity, a note (up to 100 characters) and Add to order for an available dish", () => {
    const s = sheet("Chicken adobo with rice");
    expect(text(s)).toContain("Add to order");
    expect(s).toMatch(/<textarea[^>]*maxLength="100"/);
    expect(s).toContain('aria-label="Quantity of Chicken adobo with rice"');
  });

  it("has no Add to order for a sold-out dish (BR-1)", () => {
    const s = sheet("Beef caldereta with rice");
    expect(text(s)).toContain("Sold out today");
    expect(text(s)).not.toContain("Add to order");
    expect(s).not.toContain("<textarea");
  });
});

describe("CartContents (/cart)", () => {
  const cart = (signedIn: boolean, lines = FIXTURE_CART_LINES) =>
    renderToStaticMarkup(
      <CartContents dishes={FIXTURE_DISHES} limits={LIMITS} signedIn={signedIn} cart={{ lines }} setCart={() => undefined} />,
    );

  it("marks the sold-out line, leaves it out of the estimate and blocks checkout", () => {
    const page = cart(false);
    expect(count(page, 'data-state="sold_out"')).toBe(1);
    expect(count(page, 'data-state="ok"')).toBe(3);
    expect(text(page)).toContain("Sold out. Remove it to check out.");
    expect(byTestId(page, "cart-total")).toEqual(["₱110.00"]);
    expect(page).toMatch(/<button[^>]*disabled=""[^>]*>Check out<\/button>/);
  });

  it("sends signed-out customers to sign in and back to /checkout", () => {
    const page = cart(false, FIXTURE_CART_LINES.slice(0, 3));
    expect(page).toContain('href="/login?next=%2Fcheckout"');
    expect(text(page)).toContain("Sign in to check out");
    expect(cart(true, FIXTURE_CART_LINES.slice(0, 3))).toContain('href="/checkout"');
  });

  it("shows the empty state", () => {
    expect(text(cart(false, []))).toContain("Your order is empty.");
  });
});
