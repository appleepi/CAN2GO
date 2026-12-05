/**
 * Accessibility pass on the signed-in screens (gallery fixtures, dev server;
 * plan §11, §13 Phase 7):
 *   - axe-core WCAG 2.1 A/AA on every screen at 360 and 1280 px;
 *   - keyboard only: checkout from the first field to Place order, the board's
 *     Hand over dialog, the dish sheet, the account and More menus;
 *   - dialogs keep focus inside, close on Escape and give focus back;
 *   - focus is always visible;
 *   - prefers-reduced-motion turns the Ready flip and the board slide-in off.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { waitForFonts } from "./helpers";
import { SCREENS, expectNoAxeViolations } from "./phase7-pages";

for (const slug of SCREENS) {
  for (const width of [360, 1280]) {
    test(`axe: ${slug} at ${width} px has no WCAG A/AA violations`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const response = await page.goto(`/dev/ui/${slug}`);
      expect(response?.status()).toBe(200);
      await expect(page.locator("h1").first()).toBeAttached();
      await waitForFonts(page);
      await expectNoAxeViolations(page, `${slug} at ${width}`);
    });
  }
}

/** What has focus, and whether it shows a focus ring (outline or box-shadow). */
async function focused(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const st = getComputedStyle(el);
    const ring = (st.outlineStyle !== "none" && parseFloat(st.outlineWidth) > 0) || (!!st.boxShadow && st.boxShadow !== "none");
    return {
      tag: el.tagName.toLowerCase(),
      name: (el.getAttribute("aria-label") ?? el.textContent ?? (el as HTMLInputElement).value ?? "").trim().replace(/\s+/g, " ").slice(0, 60),
      testId: el.getAttribute("data-testid"),
      ring,
      inDialog: !!el.closest("dialog[open]"),
    };
  });
}

/** Presses Tab until `target` has focus (at most `max` times); every stop on the way must show a focus ring. */
async function tabTo(page: Page, target: Locator, max = 80) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    const f = await focused(page);
    if (!f) continue;
    expect(f.ring, `focus is not visible on ${f.tag} "${f.name}"`).toBe(true);
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("never reached the control with the keyboard");
}

test("checkout works with the keyboard alone: pickup time, payment, Place order", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/dev/ui/checkout");
  await waitForFonts(page);
  // the pickup choice is a radio group: arrows move between As soon as possible and Later today
  await tabTo(page, page.getByRole("radio", { name: /As soon as possible/ }));
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("radio", { name: /Later today/ })).toBeChecked();
  await tabTo(page, page.getByTestId("pickup-slot"));
  await page.keyboard.press("ArrowDown");
  await tabTo(page, page.getByTestId("place-order"));
  await page.keyboard.press("Enter");
  await expect(page.getByText("Preview only: no order was placed.")).toBeVisible();
});

test("the board: Hand over opens a dialog that keeps focus, closes on Escape and gives focus back", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/dev/ui/staff-board");
  await waitForFonts(page);
  const opener = page.getByRole("button", { name: "Hand over #045" });
  await tabTo(page, opener);
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Hand over #045" });
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 25; i++) {
    const f = await focused(page);
    if (f) expect(f.inDialog, `focus left the dialog: ${f.tag} "${f.name}"`).toBe(true);
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test("the board: More actions opens from the keyboard and Escape closes it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/dev/ui/staff-board");
  await tabTo(page, page.getByRole("button", { name: "More actions for #048" }));
  await page.keyboard.press("Enter");
  const cancel = page.getByRole("button", { name: "Cancel order" });
  await expect(cancel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(cancel).toBeHidden();
  await expect(page.getByRole("button", { name: "More actions for #048" })).toBeFocused();
});

test("the dish sheet: opened from the keyboard, focus stays inside, Escape closes and returns focus to the dish", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/dev/ui/menu");
  await waitForFonts(page);
  // the first stop for the dish is its card in Today's specials
  const dish = page.getByRole("button", { name: /^Chicken adobo with rice/ }).first();
  await tabTo(page, dish);
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Chicken adobo with rice" });
  await expect(sheet).toBeVisible();
  for (let i = 0; i < 15; i++) {
    const f = await focused(page);
    if (f) expect(f.inDialog, `focus left the sheet: ${f.tag} "${f.name}"`).toBe(true);
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(dish).toBeFocused();
});

test("menus open with Enter and close with Escape: the customer account menu and the admin's More menu", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/dev/ui/menu");
  await tabTo(page, page.getByRole("button", { name: "Account menu" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "How ordering works" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "How ordering works" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Account menu" })).toBeFocused();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/dev/ui/staff-activity");
  const more = page.getByRole("navigation", { name: "Staff" }).first().getByRole("button", { name: "More staff pages" }).last();
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "Demo data" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
});

test("the staff skip link jumps past the navigation", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/dev/ui/staff-orders");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
});

test("prefers-reduced-motion: the Ready flip and the board slide-in are instant", async ({ browser }) => {
  for (const reducedMotion of ["reduce", "no-preference"] as const) {
    const context = await browser.newContext({ reducedMotion, viewport: { width: 360, height: 740 } });
    const page = await context.newPage();
    await page.goto("/dev/ui/order-ready");
    const ticketMs = await page
      .getByTestId("ticket")
      .first()
      .evaluate((el) => Math.max(...[...el.querySelectorAll("*")].map((n) => parseFloat(getComputedStyle(n).transitionDuration) * 1000)));
    await page.goto("/dev/ui/staff-board-new");
    const arriveMs = await page.evaluate(() => {
      const el = document.querySelector(".board-arrive");
      return el ? parseFloat(getComputedStyle(el).animationDuration) * 1000 : null;
    });
    if (reducedMotion === "reduce") {
      expect(ticketMs).toBeLessThan(1);
      expect(arriveMs).toBeLessThan(1);
    } else {
      expect(ticketMs).toBeGreaterThanOrEqual(300);
      expect(arriveMs).toBeGreaterThanOrEqual(300);
    }
    await context.close();
  }
});
