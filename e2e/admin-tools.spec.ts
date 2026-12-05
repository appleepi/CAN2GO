/**
 * Phase 7 admin tools on the gallery (fixtures, dev server): /staff/activity
 * (filter by action and day, readable labels incl. report runs, pages) and
 * /staff/data (Clear demo data needs the typed word). Screenshots at 360 and
 * 1280 px. The real pages read admin_activity_log() / clear_demo_data(), which
 * tests/db/07_hardening.test.ts covers; staff get 403 (accounts.spec.ts sweep).
 */
import { expect, test } from "@playwright/test";
import { VIEWPORTS, expectNoHorizontalScroll, shot, waitForFonts } from "./helpers";

const SCREENS = ["staff-activity", "staff-activity-filtered", "staff-activity-empty", "staff-data", "staff-data-empty"];

for (const vp of VIEWPORTS) {
  for (const slug of SCREENS) {
    test(`${slug} at ${vp.name} px`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const response = await page.goto(`/dev/ui/${slug}`);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await waitForFonts(page);
      await expectNoHorizontalScroll(page);
      await page.screenshot({ caret: "initial", path: shot(`phase7-${slug}-${vp.name}.png`), fullPage: true });
    });
  }
}

test("the activity log reads like sentences: report runs with their range, who did it, and pages", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/dev/ui/staff-activity");
  const table = page.getByTestId("activity-table");
  const sales = table.getByRole("row").filter({ hasText: "Sales by day" });
  await expect(sales).toContainText("Report run");
  await expect(sales).toContainText("Demo Owner");
  await expect(sales).toContainText("Mon, 23 Nov 2026 to Sun, 29 Nov 2026");
  await expect(table.getByRole("row").filter({ hasText: "Credit balances (balances now)" })).toHaveCount(1);
  await expect(table.getByRole("row").filter({ hasText: "System (seed or SQL editor)" })).toHaveCount(1);
  await expect(page.getByTestId("activity-count")).toHaveText("Showing 1–50 of 212.");
  await expect(page.getByRole("link", { name: "Next page" })).toHaveAttribute("href", "/staff/activity?from=2026-11-24&to=2026-11-30&page=2");
  await expect(page.getByRole("link", { name: "Previous page" })).toHaveCount(0);
  // the filter: every action has a readable name, grouped
  const select = page.getByLabel("Action");
  await expect(select.locator("optgroup")).toHaveCount(5);
  await expect(select.locator("option", { hasText: "Report run" })).toHaveAttribute("value", "report.run");
  await expect(page.getByLabel("From", { exact: true })).toHaveValue("2026-11-24");
  await expect(page.getByLabel("To", { exact: true })).toHaveValue("2026-11-30");
});

test("phones get cards instead of the table", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/dev/ui/staff-activity");
  await expect(page.getByTestId("activity-table")).toBeHidden();
  await expect(page.getByTestId("activity-cards").locator("li")).toHaveCount(12);
});

test("Clear demo data stays off until CLEAR is typed exactly", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/dev/ui/staff-data");
  await expect(page.getByTestId("demo-counts")).toContainText("32");
  const button = page.getByRole("button", { name: "Clear demo data" });
  await expect(button).toBeDisabled();
  const field = page.getByLabel("Type CLEAR to confirm");
  await field.fill("clear");
  await expect(button).toBeDisabled();
  await field.fill("CLEAR");
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.getByText("Preview only: nothing was saved.")).toBeVisible();
  await expect(field).toHaveValue("");
});

test("the admin's navigation: Activity log and Demo data sit in More, on tablets and laptops", async ({ page }) => {
  for (const width of [768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/dev/ui/staff-data");
    const bar = page.getByRole("navigation", { name: "Staff" }).first();
    await expectNoHorizontalScroll(page);
    const more = bar.getByRole("button", { name: "More staff pages" }).filter({ visible: true });
    await more.click();
    await expect(bar.getByRole("link", { name: "Activity log" })).toBeVisible();
    await expect(bar.getByRole("link", { name: "Demo data" })).toBeVisible();
    if (width === 768) for (const name of ["Users", "Settings"]) await expect(bar.getByRole("link", { name })).toBeVisible();
    await page.screenshot({ caret: "initial", path: shot(`phase7-staff-nav-more-${width}.png`) });
    await page.keyboard.press("Escape");
  }
});
