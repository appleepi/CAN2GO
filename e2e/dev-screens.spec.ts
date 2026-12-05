/**
 * Phase 1 screens that need a signed-in user, rendered with FIXTURE data on
 * the dev server (/dev/ui/<screen>; BUILD_ENV §4): /account, the staff home,
 * /staff/users, /staff/customers and a customer's detail, and the 403 page as
 * a customer and as staff. Screenshots at 360 and 1280 px for review.
 */
import { expect, test } from "@playwright/test";
import { VIEWPORTS, expectNoHorizontalScroll, shot, waitForFonts } from "./helpers";

const SCREENS = [
  { slug: "account", heading: "My account" },
  { slug: "staff-users", heading: "Users" },
  { slug: "staff-customers", heading: "Customers" },
  { slug: "staff-customer", heading: "Ana Reyes" },
  { slug: "forbidden-not-staff", heading: "This page is for canteen staff" },
  { slug: "forbidden-admin-only", heading: "Only the owner can open this page" },
];

/** Phase 2 screens (plan §13): the menu, the dish sheet, the cart, the staff menu screens and settings. */
const PHASE2_SCREENS = [
  { slug: "menu", heading: "Today's menu" },
  { slug: "menu-sheet", heading: "Today's menu", dialog: "Chicken adobo with rice" },
  { slug: "menu-sold-out-sheet", heading: "Today's menu", dialog: "Beef caldereta with rice" },
  { slug: "menu-search", heading: "Today's menu" },
  { slug: "menu-category", heading: "Today's menu" },
  { slug: "menu-empty-category", heading: "Today's menu" },
  { slug: "menu-closed", heading: "Today's menu" },
  { slug: "menu-paused", heading: "Today's menu" },
  { slug: "cart", heading: "Your order" },
  { slug: "cart-empty", heading: "Your order" },
  { slug: "staff-menu", heading: "Menu" },
  { slug: "staff-menu-admin", heading: "Menu" },
  { slug: "staff-dish-new", heading: "Add a dish" },
  { slug: "staff-dish-edit", heading: "Chicken adobo with rice" },
  { slug: "staff-categories", heading: "Categories" },
  { slug: "staff-settings", heading: "Settings" },
];

/** Phase 3 screens (plan §13): checkout, the order page in all five statuses, My orders, the pinned ticket, staff customer orders. */
const PHASE3_SCREENS = [
  { slug: "checkout", heading: "Checkout" },
  { slug: "checkout-later", heading: "Checkout" },
  { slug: "checkout-sold-out", heading: "Checkout" },
  { slug: "checkout-closed", heading: "Checkout" },
  { slug: "order-pending", heading: "Order #047" },
  { slug: "order-processing", heading: "Order #047" },
  { slug: "order-ready", heading: "Order #047" },
  { slug: "order-completed", heading: "Order #047" },
  { slug: "order-cancelled", heading: "Order #047" },
  { slug: "orders", heading: "My orders" },
  { slug: "orders-empty", heading: "My orders" },
  { slug: "menu-pinned", heading: "Today's menu" },
  { slug: "staff-customer", heading: "Ana Reyes" },
];

/**
 * Phase 4 screens (plan §13): the board (columns at 1280 and 768 px, tabs at
 * 360 px), a new-order highlight, the hand-over dialog (cash with change;
 * GCash with a reference), the cancel dialog, the quick sold-out panel, the
 * pause dialog, /staff/orders, /staff/orders/[code], the customer's bell,
 * /notifications, the Ready pop-up and the notification prompt.
 */
const TABLET = { name: "768", width: 768, height: 1024 } as const;
const PHASE4_SCREENS: { slug: string; heading: string; dialog?: string; tablet?: boolean; viewportOnly?: boolean }[] = [
  { slug: "staff-board", heading: "Order board", tablet: true },
  { slug: "staff-board-new", heading: "Order board" },
  { slug: "staff-board-done", heading: "Order board", tablet: true },
  { slug: "staff-board-hand-over-cash", heading: "Order board", dialog: "Hand over #045" },
  { slug: "staff-board-hand-over-gcash", heading: "Order board", dialog: "Hand over #045" },
  { slug: "staff-board-cancel", heading: "Order board", dialog: "Cancel #046?" },
  { slug: "staff-board-sold-out", heading: "Order board", dialog: "Sold out" },
  { slug: "staff-board-pause", heading: "Order board", dialog: "Pause online ordering?" },
  { slug: "staff-orders", heading: "Orders", tablet: true },
  { slug: "staff-order", heading: "Order #047" },
  { slug: "staff-order-done", heading: "Order #041" },
  { slug: "customer-bell", heading: "Today's menu", viewportOnly: true },
  { slug: "notifications", heading: "Notifications" },
  { slug: "notifications-empty", heading: "Notifications" },
  { slug: "order-ready-toast", heading: "Order #047", viewportOnly: true },
  { slug: "order-prompt", heading: "Order #047" },
];

for (const s of PHASE4_SCREENS) {
  const viewports = s.tablet ? [VIEWPORTS[0], TABLET, VIEWPORTS[1]] : VIEWPORTS;
  for (const vp of viewports) {
    test(`phase 4: ${s.slug} at ${vp.name} px`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const response = await page.goto(`/dev/ui/${s.slug}`);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: s.heading })).toBeAttached();
      if (s.dialog) await expect(page.getByRole("dialog", { name: s.dialog })).toBeVisible();
      await waitForFonts(page);
      await expectNoHorizontalScroll(page);
      // dialogs and pop-ups: a viewport shot shows them as staff and customers see them
      // animations finished, so a card that just slid in is shown as it ends up
      await page.screenshot({ caret: "initial", animations: "disabled", path: shot(`phase4-${s.slug}-${vp.name}.png`), fullPage: !s.dialog && !s.viewportOnly });
    });
  }
}

test.describe("the board in the browser (fixtures, no backend)", () => {
  test("phones get tabs; from 768 px all three columns show", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/dev/ui/staff-board");
    await expect(page.getByRole("tab", { name: "New (2)" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("column-new")).toBeVisible();
    await expect(page.getByTestId("column-ready")).toBeHidden();
    await page.getByRole("tab", { name: "Ready (1)" }).click();
    await expect(page.getByTestId("column-ready")).toBeVisible();
    await expect(page.getByTestId("column-new")).toBeHidden();
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect(page.getByRole("tablist")).toBeHidden();
    for (const c of ["new", "preparing", "ready"]) await expect(page.getByTestId(`column-${c}`)).toBeVisible();
  });

  test("Hand over on an unpaid order opens the payment step with the change preview", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/dev/ui/staff-board");
    await page.getByRole("button", { name: "Hand over #045" }).click();
    const dialog = page.getByRole("dialog", { name: "Hand over #045" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("payment-total")).toHaveText("₱110.00");
    await dialog.getByLabel("Amount received").fill("200");
    await expect(dialog.getByTestId("change-preview")).toHaveText("Change: ₱90.00");
    await dialog.getByLabel("Amount received").fill("100");
    await expect(dialog.getByTestId("change-preview")).toHaveText("₱10.00 short of the total");
    await expect(dialog.getByRole("button", { name: "Record payment and hand over" })).toBeDisabled();
    await dialog.getByRole("button", { name: "Exact amount" }).click();
    await expect(dialog.getByTestId("change-preview")).toHaveText("Change: ₱0.00");
    await dialog.getByText("GCash", { exact: true }).click();
    await expect(dialog.getByLabel("Reference number")).toBeVisible();
    await expect(dialog.getByLabel("Amount received")).toHaveCount(0);
    // the preview action answers like a refused save: the dialog stays and says so
    await dialog.getByLabel("Reference number").fill("1009 234 567890");
    await dialog.getByRole("button", { name: "Record payment and hand over" }).click();
    await expect(dialog.getByText("Preview only: nothing was saved.")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("More actions opens Cancel order with the reasons; the chime switch and Done today toggle", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/dev/ui/staff-board");
    await page.getByRole("button", { name: "More actions for #048" }).click();
    await page.getByRole("button", { name: "Cancel order" }).click();
    const dialog = page.getByRole("dialog", { name: "Cancel #048?" });
    await expect(dialog.getByRole("radio")).toHaveCount(5);
    await dialog.getByRole("radio", { name: "Other" }).check();
    await expect(dialog.getByLabel("Note (required for Other)")).toBeVisible();
    await dialog.getByRole("button", { name: "Keep order" }).click();
    await expect(dialog).toBeHidden();
    const chime = page.getByTestId("chime-switch");
    await expect(chime).toHaveAttribute("aria-checked", "false");
    await chime.click();
    await expect(chime).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("done-today").getByTestId("board-card").first()).toBeHidden();
    await page.getByText("Done today").click();
    await expect(page.getByTestId("done-today").getByTestId("board-card")).toHaveCount(4);
    await expect(page).toHaveTitle("(2) New orders | CAN2GO staff");
  });
});

for (const vp of VIEWPORTS) {
  for (const s of PHASE3_SCREENS) {
    test(`phase 3: ${s.slug} at ${vp.name} px`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const response = await page.goto(`/dev/ui/${s.slug}`);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: s.heading })).toBeVisible();
      await waitForFonts(page);
      await expectNoHorizontalScroll(page);
      await page.screenshot({ caret: "initial", path: shot(`phase3-${s.slug}-${vp.name}.png`), fullPage: true });
    });
  }
}

for (const vp of VIEWPORTS) {
  for (const s of PHASE2_SCREENS) {
    test(`phase 2: ${s.slug} at ${vp.name} px`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const response = await page.goto(`/dev/ui/${s.slug}`);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: s.heading })).toBeAttached();
      if (s.dialog) await expect(page.getByRole("dialog", { name: s.dialog })).toBeVisible();
      await waitForFonts(page);
      await expectNoHorizontalScroll(page);
      // the sheet is a modal: a viewport shot shows it as the customer sees it
      await page.screenshot({ caret: "initial", path: shot(`phase2-${s.slug}-${vp.name}.png`), fullPage: !s.dialog });
    });
  }
}

for (const vp of VIEWPORTS) {
  for (const s of SCREENS) {
    test(`${s.slug} at ${vp.name} px`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const response = await page.goto(`/dev/ui/${s.slug}`);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: s.heading })).toBeVisible();
      await waitForFonts(page);
      await expectNoHorizontalScroll(page);
      await page.screenshot({ caret: "initial", path: shot(`phase1-${s.slug}-${vp.name}.png`), fullPage: true });
    });
  }
}

test("the staff navigation links only to pages that exist", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/dev/ui/staff-users");
  // the links shown in the bar (closed "More" menus render their links hidden; Phase 7 puts Activity log and Demo data there, D-92)
  const visibleLinks = (as: Element[]) => as.filter((a) => a.checkVisibility()).map((a) => a.getAttribute("href"));
  const links = await page.locator("header nav a").evaluateAll(visibleLinks);
  expect(links).toEqual(["/staff", "/staff/orders", "/staff/payments", "/staff/menu", "/staff/customers", "/staff/reports/sales", "/staff/users", "/staff/settings"]);
  const more = await page.locator("header nav a").evaluateAll((as) => as.filter((a) => !a.checkVisibility()).map((a) => a.getAttribute("href")));
  expect([...new Set(more)].sort()).toEqual(["/staff/activity", "/staff/data", "/staff/reports/sales", "/staff/settings", "/staff/users"]);
  // staff (not admin) don't see Users
  await page.goto("/dev/ui/staff-customers");
  const staffLinks = await page.locator("header nav a").evaluateAll(visibleLinks);
  expect(staffLinks).toEqual(["/staff", "/staff/orders", "/staff/payments", "/staff/menu", "/staff/customers", "/staff/reports/sales"]);
  await page.getByRole("button", { name: "Staff account menu" }).click();
  await expect(page.getByRole("link", { name: "My account" })).toHaveAttribute("href", "/account");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("the last active admin can't be demoted or deactivated from the list", async ({ page }) => {
  await page.goto("/dev/ui/staff-users");
  const owner = page.getByTestId("user-row").filter({ hasText: "owner@example.com" });
  await expect(owner.getByRole("combobox")).toBeDisabled();
  await expect(owner.getByRole("button", { name: "Deactivate" })).toBeDisabled();
  await expect(owner).toContainText("The last active admin can't be demoted or deactivated.");
  const crew = page.getByTestId("user-row").filter({ hasText: "kent.cruz@example.com" });
  await expect(crew.getByRole("button", { name: "Change role" })).toHaveCount(0); // until another role is picked
  await crew.getByRole("combobox").selectOption("admin");
  await expect(crew.getByRole("button", { name: "Change role" })).toBeEnabled();
  await expect(page.getByTestId("user-row").filter({ hasText: "rosa.lim@example.com" })).toContainText("Deactivated");
});

test("the register form shows the student number only for students", async ({ page }) => {
  await page.goto("/dev/ui#account-forms");
  const form = page.locator("#account-forms form").nth(1);
  // the fixture state is a student
  await expect(form.getByLabel("Student number (optional)")).toBeVisible();
  await form.getByRole("radio", { name: "Visitor" }).check();
  await expect(form.getByLabel("Student number (optional)")).toHaveCount(0);
  await form.getByRole("radio", { name: "Student" }).check();
  await expect(form.getByLabel("Student number (optional)")).toBeVisible();
  await expect(form.getByText("Tick the box to agree to the privacy notice.")).toBeVisible();
});

test("/dev/ui shows the 403 page in the gallery", async ({ page }) => {
  await page.goto("/dev/ui#forbidden");
  await expect(page.locator("#forbidden").getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute(
    "href",
    "/login?next=%2Fstaff%2Fusers",
  );
});
