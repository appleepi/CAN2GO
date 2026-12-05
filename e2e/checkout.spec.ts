/**
 * Phase 3 checkout and order-page behaviour in the browser, on the /dev/ui
 * fixture screens (dev server, no backend): choosing a pickup slot, one
 * request ID per checkout attempt (a second tap reuses it), and the Cancel
 * order confirmation. Placing real orders needs a Supabase project
 * (E2E_SUPABASE=1); the order engine itself is covered by tests/db/03_orders.test.ts.
 */
import { expect, test } from "@playwright/test";

const REQUEST_ID_KEY = "can2go.checkout.request.v1";

test("Later today offers 15-minute slots from 11:45 AM to 4:45 PM", async ({ page }) => {
  await page.goto("/dev/ui/checkout");
  await expect(page.getByTestId("pickup-slot")).toHaveCount(0);
  await page.getByRole("radio", { name: /Later today/ }).check();
  const slot = page.getByTestId("pickup-slot");
  await expect(slot).toBeVisible();
  const options = await slot.locator("option").allTextContents();
  expect(options[0]).toBe("11:45 AM");
  expect(options.at(-1)).toBe("4:45 PM");
  await slot.selectOption({ label: "12:15 PM" });
  await expect(slot.locator("option:checked")).toHaveText("12:15 PM");
});

test("Place order keeps one request ID per checkout attempt (a second tap reuses it)", async ({ page }) => {
  await page.goto("/dev/ui/checkout");
  await page.evaluate((key) => sessionStorage.removeItem(key), REQUEST_ID_KEY);
  const place = page.getByTestId("place-order");
  await expect(place).toBeEnabled();
  await place.click();
  await expect(page.getByText("Preview only: no order was placed.")).toBeVisible();
  const first = await page.evaluate((key) => sessionStorage.getItem(key), REQUEST_ID_KEY);
  expect(first).toMatch(/^[0-9a-f-]{36}$/);
  await place.click();
  await expect(page.getByText("Preview only: no order was placed.")).toBeVisible();
  // a reload is the same attempt too
  await page.reload();
  await page.getByTestId("place-order").click();
  await expect(page.getByText("Preview only: no order was placed.")).toBeVisible();
  expect(await page.evaluate((key) => sessionStorage.getItem(key), REQUEST_ID_KEY)).toBe(first);
});

test("Place order is off while the canteen is closed, and the page says when it opens", async ({ page }) => {
  await page.goto("/dev/ui/checkout-closed");
  await expect(page.getByText("The canteen is closed. Online ordering opens")).toBeVisible();
  await expect(page.getByTestId("place-order")).toBeDisabled();
});

test("Cancel order asks first, and Keep my order backs out", async ({ page }) => {
  await page.goto("/dev/ui/order-pending");
  await page.getByTestId("cancel-order").click();
  const confirm = page.getByTestId("cancel-confirm");
  await expect(confirm).toContainText("Cancel this order?");
  await confirm.getByRole("button", { name: "Keep my order" }).click();
  await expect(confirm).toHaveCount(0);
  await page.getByTestId("cancel-order").click();
  await page.getByRole("button", { name: "Yes, cancel order" }).click();
  await expect(page.getByText("Preview only: the order wasn't cancelled.")).toBeVisible();
});

test("Cancel order is only offered while the order is Placed", async ({ page }) => {
  for (const status of ["processing", "ready", "completed", "cancelled"]) {
    await page.goto(`/dev/ui/order-${status}`);
    await expect(page.getByRole("heading", { level: 1, name: "Order #047" })).toBeVisible();
    await expect(page.getByTestId("cancel-order")).toHaveCount(0);
  }
});

test("the account menu links to My orders when signed in", async ({ page }) => {
  await page.goto("/dev/ui/orders");
  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(page.getByRole("link", { name: "My orders" })).toHaveAttribute("href", "/orders");
});
