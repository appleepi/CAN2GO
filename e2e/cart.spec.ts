/**
 * Phase 2 on the production build with placeholder env (no backend):
 * the home page fails soft, the cart lives in browser storage and survives a
 * reload, /cart can't re-check the menu and says so, and checkout asks
 * signed-out visitors to sign in and come back (§5.2, §5.3).
 */
import { expect, test } from "@playwright/test";
import { VIEWPORTS, expectNoHorizontalScroll, shot, waitForFonts } from "./helpers";

const STORED = {
  lines: [
    { dishId: "00000000-0000-4000-8000-000000002005", name: "Chicken adobo with rice", price: "75.00", qty: 1, note: "More sauce" },
    { dishId: "00000000-0000-4000-8000-000000002030", name: "Extra rice", price: "15.00", qty: 1, note: "" },
    { dishId: "00000000-0000-4000-8000-000000002022", name: "Iced tea", price: "20.00", qty: 1, note: "" },
  ],
};

for (const vp of VIEWPORTS) {
  test(`home without a backend at ${vp.name} px: "The menu didn't load", no sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto("/");
    await expect(page.getByTestId("menu-error")).toBeVisible();
    await waitForFonts(page);
    await expectNoHorizontalScroll(page);
    await page.screenshot({ caret: "initial", path: shot(`phase2-home-failsoft-${vp.name}.png`), fullPage: true });
  });
}

test("the cart is kept in browser storage and survives a reload", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/cart");
  await expect(page.getByTestId("cart-empty")).toBeVisible();
  await page.evaluate((cart) => localStorage.setItem("can2go.cart.v1", JSON.stringify(cart)), STORED);
  await page.reload();

  await expect(page.getByTestId("cart-line")).toHaveCount(3);
  await expect(page.getByText("We couldn't check today's menu just now")).toBeVisible();
  await expect(page.getByTestId("cart-total")).toHaveText("₱110.00");
  await expect(page.getByRole("link", { name: "Sign in to check out" })).toHaveAttribute("href", "/login?next=%2Fcheckout");
  await expectNoHorizontalScroll(page);
  await page.screenshot({ caret: "initial", path: shot("phase2-cart-failsoft-360.png"), fullPage: true });

  await page.getByTestId("cart-line").filter({ hasText: "Iced tea" }).getByRole("button", { name: /Remove/ }).click();
  await expect(page.getByTestId("cart-total")).toHaveText("₱90.00");
  await page.reload();
  await expect(page.getByTestId("cart-line")).toHaveCount(2);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("can2go.cart.v1")!));
  expect(stored.lines.map((l: { name: string }) => l.name)).toEqual(["Chicken adobo with rice", "Extra rice"]);
});

test("the cart still works when browser storage is blocked (in memory)", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
  });
  await page.goto("/cart");
  await expect(page.getByTestId("cart-empty")).toBeVisible();
});

test("checkout sends signed-out visitors to sign in, then back to /checkout", async ({ page }) => {
  await page.goto("/checkout");
  await expect(page).toHaveURL(/\/login\?next=%2Fcheckout$/);
});
