/**
 * Phase 5 screens (plan §13: credit accounts, voids and receipts), rendered
 * with FIXTURE data on the dev server (/dev/ui/<screen>; BUILD_ENV §4):
 * checkout with Charge to my account (enough and not enough), the hand-over
 * with Charge to account, /staff/payments (a voided entry, the void dialog,
 * the record-credit-payment form), the staff customer credit panel (admin),
 * the /account credit section, a voided settlement, and the receipt on 80 mm
 * and A4 paper with print media emulation. Screenshots at 360 and 1280 px.
 */
import { expect, test, type Page } from "@playwright/test";
import { VIEWPORTS, expectNoHorizontalScroll, shot, waitForFonts } from "./helpers";

const SCREENS: { slug: string; heading: string; dialog?: string }[] = [
  { slug: "checkout-credit", heading: "Checkout" },
  { slug: "checkout-credit-short", heading: "Checkout" },
  { slug: "staff-board-hand-over-credit", heading: "Order board", dialog: "Hand over #045" },
  { slug: "staff-payments", heading: "Payments" },
  { slug: "staff-payments-void", heading: "Payments", dialog: "Void this entry?" },
  { slug: "staff-payments-record", heading: "Payments", dialog: "Record credit payment" },
  { slug: "staff-payments-find", heading: "Payments", dialog: "Record credit payment" },
  { slug: "staff-customer-credit", heading: "Ana Reyes" },
  { slug: "staff-customer-delete", heading: "Ana Reyes", dialog: "Delete this customer's details?" },
  { slug: "account", heading: "My account" },
  { slug: "account-unpaid", heading: "My account" },
  { slug: "staff-customer-unpaid", heading: "Ana Reyes" },
  { slug: "staff-order-voided", heading: "Order #041" },
  { slug: "receipt-80mm", heading: "Receipt for order #041" },
  { slug: "receipt-a4", heading: "Receipt for order #041" },
];

for (const s of SCREENS) {
  for (const vp of VIEWPORTS) {
    test(`phase 5: ${s.slug} at ${vp.name} px`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const response = await page.goto(`/dev/ui/${s.slug}`);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: s.heading })).toBeAttached();
      if (s.dialog) await expect(page.getByRole("dialog", { name: s.dialog })).toBeVisible();
      await waitForFonts(page);
      await expectNoHorizontalScroll(page);
      await page.screenshot({ caret: "initial", animations: "disabled", path: shot(`phase5-${s.slug}-${vp.name}.png`), fullPage: !s.dialog });
    });
  }
}

/** Nothing inside the receipt reaches past its right edge (no cut-off text), and the page doesn't scroll sideways. */
async function expectNothingCutOff(page: Page) {
  const overflow = await page.evaluate(() => {
    const receipt = document.querySelector<HTMLElement>('[data-testid="receipt"]');
    if (!receipt) return ["no receipt"];
    const box = receipt.getBoundingClientRect();
    const out: string[] = [];
    for (const el of receipt.querySelectorAll<HTMLElement>("*")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || el.closest(".sr-only")) continue;
      if (r.right > box.right + 0.5 || r.left < box.left - 0.5) out.push(`${el.tagName} "${el.textContent?.trim().slice(0, 30)}" ${r.left}-${r.right} vs ${box.left}-${box.right}`);
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible") out.push(`${el.tagName} scrolls`);
    }
    if (box.right > document.documentElement.clientWidth + 0.5) out.push(`receipt ${box.right} > page ${document.documentElement.clientWidth}`);
    return out;
  });
  expect(overflow).toEqual([]);
  await expectNoHorizontalScroll(page);
}

// 80 mm ≈ 302 px and A4 ≈ 794 px at 96 dpi; print media hides the toolbar.
const PRINTS = [
  { slug: "receipt-80mm", width: 302, name: "80mm" },
  { slug: "receipt-80mm-gcash", width: 302, name: "80mm-gcash" },
  { slug: "receipt-a4", width: 794, name: "a4" },
  { slug: "receipt-a4-gcash", width: 794, name: "a4-gcash" },
];

for (const p of PRINTS) {
  test(`phase 5: the receipt prints on ${p.name} without cut-off text`, async ({ page }) => {
    await page.setViewportSize({ width: p.width, height: 1100 });
    await page.emulateMedia({ media: "print" });
    await page.goto(`/dev/ui/${p.slug}`);
    await waitForFonts(page);
    const receipt = page.getByTestId("receipt");
    await expect(receipt).toBeVisible();
    await expect(page.getByRole("button", { name: "Print" })).toBeHidden(); // the toolbar never prints
    await expect(receipt).toContainText("BBC Cafeteria – CSU Main");
    await expect(receipt).toContainText("Thanks for ordering with CAN2GO.");
    await expectNothingCutOff(page);
    await page.screenshot({ path: shot(`phase5-print-${p.name}.png`), fullPage: true });
  });
}

test.describe("Phase 5 in the browser (fixtures, no backend)", () => {
  test("the staff customer page and /account show the same status and figures for Ana", async ({ page }) => {
    const read = async (slug: string) => {
      await page.goto(`/dev/ui/${slug}`);
      const out: Record<string, string> = {};
      for (const id of ["credit-status", "credit-balance", "credit-available", "credit-limit"]) out[id] = (await page.getByTestId(id).first().textContent()) ?? "";
      return out;
    };
    const staff = await read("staff-customer");
    const customer = await read("account");
    expect(customer).toEqual(staff);
    expect(customer).toEqual({ "credit-status": "Active", "credit-balance": "₱95.00", "credit-available": "₱355.00", "credit-limit": "₱500.00" });
  });

  test("unpaid picked-up orders (payment voided) are listed on both pages with the amount and a link to the order (D-101)", async ({ page }) => {
    await page.goto("/dev/ui/staff-customer-unpaid");
    let list = page.getByTestId("unpaid-orders");
    await expect(list).toContainText("Unpaid orders");
    await expect(list).toContainText("₱75.00");
    await expect(list.getByRole("link", { name: /Order #019/ })).toHaveAttribute("href", "/staff/orders/C2G-PX3T9D");
    await page.goto("/dev/ui/account-unpaid");
    list = page.getByTestId("unpaid-orders");
    await expect(list).toContainText("Please pay at the counter.");
    await expect(list.getByRole("link", { name: /Order #019/ })).toHaveAttribute("href", "/orders/C2G-PX3T9D");
    await page.goto("/dev/ui/account");
    await expect(page.getByTestId("unpaid-orders")).toHaveCount(0);
  });

  test("checkout: Charge to my account can be chosen with enough credit and is disabled without", async ({ page }) => {
    await page.goto("/dev/ui/checkout-credit");
    await expect(page.getByRole("radio", { name: /Charge to my account/ })).toBeChecked();
    await page.getByRole("radio", { name: /Pay at the counter/ }).check();
    await page.getByRole("radio", { name: /Charge to my account/ }).check();
    await page.goto("/dev/ui/checkout-credit-short");
    await expect(page.getByRole("radio", { name: /Charge to my account/ })).toBeDisabled();
    await expect(page.getByTestId("pay-credit")).toContainText("Only ₱40.00 available on your account");
  });

  test("hand-over: Account is chosen for a credit order; switching to cash brings the cash helper back", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/dev/ui/staff-board-hand-over-credit");
    const dialog = page.getByRole("dialog", { name: "Hand over #045" });
    await expect(dialog.getByTestId("credit-available")).toHaveText("₱450.00");
    await expect(dialog.getByRole("button", { name: "Charge to account and hand over" })).toBeEnabled();
    await dialog.getByText("Cash", { exact: true }).click();
    await expect(dialog.getByLabel("Amount received")).toBeVisible();
    await expect(dialog.getByTestId("credit-box")).toHaveCount(0);
    await dialog.getByText("Account", { exact: true }).click();
    await dialog.getByRole("button", { name: "Charge to account and hand over" }).click();
    await expect(dialog.getByText("Preview only: nothing was saved.")).toBeVisible();
  });

  test("payments: the void dialog needs a reason; the credit-payment form refuses more than the balance", async ({ page }) => {
    await page.goto("/dev/ui/staff-payments");
    await expect(page.locator('[data-voided="true"]')).toHaveCount(1);
    await page.getByRole("button", { name: /^Void Order payment, Cash, order #041/ }).click();
    const voidDialog = page.getByRole("dialog", { name: "Void this entry?" });
    await voidDialog.getByRole("button", { name: "Void entry" }).click();
    await expect(voidDialog.getByText("Write why the entry is voided.")).toBeVisible();
    await voidDialog.getByRole("button", { name: "Keep it" }).click();

    await page.getByRole("button", { name: "Record credit payment" }).click();
    const form = page.getByRole("dialog", { name: "Record credit payment" });
    await form.getByLabel("Customer").fill("Ana");
    await form.getByRole("button", { name: "Find" }).click();
    await form.getByRole("button", { name: /Ana Reyes/ }).click();
    await expect(form.getByTestId("credit-payment-balance")).toHaveText("₱95.00");
    await form.getByLabel("Amount paid").fill("500");
    await expect(form.getByText("More than the balance of ₱95.00.")).toBeVisible();
    await expect(form.getByRole("button", { name: "Record credit payment" })).toBeDisabled();
    await form.getByRole("button", { name: "Whole balance" }).click();
    await expect(form.getByLabel("Amount paid")).toHaveValue("95.00");
    await form.getByLabel("Cash received (optional)").fill("100");
    await expect(form.getByText("Change: ₱5.00")).toBeVisible();
  });
});
