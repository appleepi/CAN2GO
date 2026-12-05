/**
 * Phase 1 end-to-end against a REAL Supabase project (plan §13 Accept):
 * register -> sign in -> edit profile, then a customer gets 403 on /staff.
 * With staff credentials it also checks staff 200 / admin-only 403.
 *
 * Runs only when E2E_SUPABASE=1 and real NEXT_PUBLIC_SUPABASE_* values are
 * set (and email confirmation is off in the project, or the sign-in step can't
 * follow the sign-up). Otherwise every test is skipped and the report says
 * "not verified (needs a Supabase project)".
 *   E2E_STAFF_EMAIL / E2E_STAFF_PASSWORD  an active staff account (optional)
 */
import { expect, test } from "@playwright/test";
import { ADMIN_ROUTES, STAFF_ROUTES } from "../lib/auth/sitemap";

const LIVE = process.env.E2E_SUPABASE === "1";

test.describe("accounts against a real Supabase project", () => {
  test.skip(!LIVE, "not verified (needs a Supabase project): set E2E_SUPABASE=1 and real NEXT_PUBLIC_SUPABASE_* values");

  test("register -> sign in -> edit profile; a customer gets 403 on /staff", async ({ page }) => {
    const stamp = Date.now();
    const email = `e2e-${stamp}@example.com`;
    const password = `pickup-${stamp}`;

    await page.goto("/register");
    await page.getByLabel("Full name").fill("E2E Customer");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("radio", { name: "Student" }).check();
    await page.getByLabel("Mobile number (optional)").fill("0917 000 0099");
    await page.getByLabel("Student number (optional)").fill("2026-99999");
    await page.getByRole("checkbox", { name: /I have read the privacy notice/ }).check();
    await page.getByRole("button", { name: "Create account" }).click();

    const confirmation = page.getByText("Check your email to finish signing up.");
    await Promise.race([page.waitForURL("/"), confirmation.waitFor()]);
    test.skip(await confirmation.isVisible(), "email confirmation is on in this project: confirm by email, then sign in");

    // sign out and back in
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.goto("/login?next=/account");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("wrong-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Email or password is wrong.")).toBeVisible();
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("/account");

    await expect(page.getByLabel("Email")).toHaveValue(email);
    await expect(page.getByLabel("Mobile number (optional)")).toHaveValue("0917 000 0099");
    await page.getByLabel("Full name").fill("E2E Customer Edited");
    await page.getByLabel("Mobile number (optional)").fill("+63 917 000 0098");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Profile saved.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Full name")).toHaveValue("E2E Customer Edited");
    await expect(page.getByLabel("Mobile number (optional)")).toHaveValue("0917 000 0098");

    // signed in as a customer: every staff route is 403
    for (const path of [...STAFF_ROUTES, ...ADMIN_ROUTES]) {
      const response = await page.request.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(403);
    }
    await page.goto("/staff");
    await expect(page.getByRole("heading", { name: "This page is for canteen staff" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to the menu" })).toBeVisible();
  });

  test("staff get 200 on staff pages and 403 on admin-only pages", async ({ page }) => {
    const staffEmail = process.env.E2E_STAFF_EMAIL;
    const staffPassword = process.env.E2E_STAFF_PASSWORD;
    test.skip(!staffEmail || !staffPassword, "not verified: set E2E_STAFF_EMAIL and E2E_STAFF_PASSWORD (an active staff account)");

    await page.goto("/login");
    await page.getByLabel("Email").fill(staffEmail!);
    await page.getByLabel("Password").fill(staffPassword!);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("/staff");

    // the staff pages that exist in Phase 1 answer 200; later pages are 404 until built
    for (const path of ["/staff", "/staff/customers"]) {
      expect((await page.request.get(path)).status(), path).toBe(200);
    }
    for (const path of ADMIN_ROUTES) {
      expect((await page.request.get(path, { maxRedirects: 0 })).status(), path).toBe(403);
    }
  });
});
