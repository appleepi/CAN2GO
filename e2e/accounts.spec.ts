/**
 * Phase 1 acceptance on the production build with placeholder env (plan §13):
 *   - the 403 sweep: anonymous requests to /staff and every /staff/* route of
 *     §6 get HTTP 403 and the 403 page with a sign-in link (NFR-02, BR-5);
 *   - the public account pages, /privacy and /help render at 360 and 1280 px
 *     with no horizontal scroll (screenshots for review);
 *   - every link in the signed-out account menu leads to a real page.
 * Customer, staff and admin outcomes need a Supabase project: they are proven
 * by lib/auth/access.test.ts (pure function) and tests/db/01_accounts.test.ts
 * (RLS), and in the browser by accounts-live.spec.ts when E2E_SUPABASE=1.
 */
import { expect, test } from "@playwright/test";
import { ADMIN_ROUTES, STAFF_API_ROUTES, STAFF_ROUTES } from "../lib/auth/sitemap";
import { VIEWPORTS, expectNoHorizontalScroll, shot, waitForFonts } from "./helpers";

const ALL_STAFF_ROUTES = [...STAFF_ROUTES, ...ADMIN_ROUTES];

test.describe("403 sweep: anonymous requests to /staff (NFR-02, BR-5)", () => {
  for (const path of ALL_STAFF_ROUTES) {
    test(`GET ${path} -> 403 with the sign-in page`, async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(403);
      expect(response.headers()["cache-control"]).toContain("no-store");
      expect(response.headers()["x-robots-tag"]).toBe("noindex");
      const html = await response.text();
      expect(html).toContain("Staff sign-in needed");
      expect(html).toContain(`/login?next=${encodeURIComponent(path)}`);
    });
  }

  // Phase 6: the report CSVs are guarded like the staff pages, with a plain-text 403
  for (const path of STAFF_API_ROUTES) {
    test(`GET ${path} -> plain-text 403, no CSV`, async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(403);
      expect(response.headers()["content-type"]).toContain("text/plain");
      expect(response.headers()["cache-control"]).toContain("no-store");
      expect(await response.text()).toBe("Forbidden");
    });
  }

  test("odd spellings of the CSV route are refused too; an unknown report is never served", async ({ request }) => {
    for (const path of ["/API/reports/sales.csv", "/api/Reports/credit.csv", "/api//reports/sales.csv", "/api/reports/%73ales.csv", "/api/reports", "/api/reports/nope.csv"]) {
      // "//" is first redirected (308) by Next.js, then refused
      const response = await request.get(path, { maxRedirects: 0 });
      expect([308, 403, 404], path).toContain(response.status());
      expect(await response.text(), path).not.toContain("Date,");
    }
    for (const path of ["/api/reports/%73ales.csv", "/api/reports/nope.csv", "/API/reports/sales.csv", "/api//reports/sales.csv"]) {
      expect((await request.get(path)).status(), path).toBe(403);
    }
  });

  test("odd spellings of staff paths are refused too", async ({ request }) => {
    // "/staff/" is first redirected to "/staff" by Next.js, then refused
    for (const path of ["/STAFF", "/%73taff", "/%73taff/users", "/staff/", "/staff/x.png", "/staff/users.json", "/staff//users"]) {
      const response = await request.get(path);
      expect([403, 404], path).toContain(response.status());
      // never a staff page: either the 403 page or "not found"
      expect(await response.text(), path).not.toContain("Staff home");
    }
    for (const path of ["/STAFF", "/%73taff/users", "/staff/x.png", "/staff/"]) {
      expect((await request.get(path)).status(), path).toBe(403);
    }
  });

  test("form posts and Server Action calls to /staff get a plain-text 403", async ({ request }) => {
    for (const path of ["/staff", "/staff/users", "/staff/customers/3f0c1a7e-0000-4000-8000-000000000001"]) {
      const response = await request.post(path, { data: "userId=x&role=admin", headers: { "content-type": "application/x-www-form-urlencoded", "next-action": "0".repeat(40) } });
      expect(response.status(), path).toBe(403);
      expect(await response.text()).toBe("Forbidden");
    }
  });

  test("the fixture screens of /dev/ui are 404 in production", async ({ request }) => {
    for (const path of ["/dev/ui/staff-users", "/dev/ui/account"]) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
  });

  test("/access-denied itself answers 403", async ({ request }) => {
    expect((await request.get("/access-denied")).status()).toBe(403);
  });

  for (const vp of VIEWPORTS) {
    test(`the 403 page at ${vp.name} px: sign-in link back to the page, and the menu`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const response = await page.goto("/staff/users");
      expect(response?.status()).toBe(403);
      await expect(page).toHaveURL(/\/staff\/users$/);
      await expect(page.getByRole("heading", { level: 1, name: "Staff sign-in needed" })).toBeVisible();
      await expect(page.getByText("Error 403: access denied")).toBeVisible();
      await expect(page.getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute("href", "/login?next=%2Fstaff%2Fusers");
      await expect(page.getByRole("link", { name: "Go to the menu" })).toHaveAttribute("href", "/");
      await waitForFonts(page);
      await expectNoHorizontalScroll(page);
      await page.screenshot({ caret: "initial", path: shot(`phase1-403-${vp.name}.png`), fullPage: true });
    });
  }
});

const PAGES = [
  { path: "/login", heading: "Sign in", shot: "login" },
  { path: "/register", heading: "Create an account", shot: "register" },
  { path: "/forgot-password", heading: "Forgot your password?", shot: "forgot-password" },
  { path: "/reset-password", heading: "Choose a new password", shot: "reset-password" },
  { path: "/privacy", heading: "Privacy notice", shot: "privacy" },
  { path: "/help", heading: "How ordering works", shot: "help" },
];

test.describe("public account pages, privacy and help", () => {
  for (const vp of VIEWPORTS) {
    for (const p of PAGES) {
      test(`${p.path} at ${vp.name} px`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const response = await page.goto(p.path);
        expect(response?.status()).toBe(200);
        await expect(page.getByRole("heading", { level: 1, name: p.heading })).toBeVisible();
        await waitForFonts(page);
        await expectNoHorizontalScroll(page);
        await page.screenshot({ caret: "initial", path: shot(`phase1-${p.shot}-${vp.name}.png`), fullPage: true });
      });
    }
  }

  test("without a backend the forms say accounts aren't available, and are disabled", async ({ page }) => {
    await page.goto("/register");
    await expect(page.getByText("Accounts aren't available yet")).toBeVisible();
    await expect(page.getByRole("button", { name: "Create account" })).toBeDisabled();
    await page.goto("/login");
    await expect(page.getByRole("button", { name: "Sign in" })).toBeDisabled();
  });

  test("the register form asks for consent and links to the privacy notice", async ({ page }) => {
    await page.goto("/register");
    await expect(page.getByRole("checkbox", { name: /I have read the privacy notice/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "privacy notice" })).toHaveAttribute("href", "/privacy");
    for (const type of ["Student", "Faculty or employee", "Visitor"]) {
      await expect(page.getByRole("radio", { name: type })).toBeVisible();
    }
    await expect(page.getByLabel("Mobile number (optional)")).toBeVisible();
  });

  test("/privacy is marked as a draft for the canteen operator and the DPO", async ({ page }) => {
    await page.goto("/privacy");
    await expect(page.getByTestId("draft-note")).toContainText(
      "Draft — for review by the canteen operator and the Data Protection Officer",
    );
    await expect(page.getByText("Version v1.")).toBeVisible();
  });

  test("/account sends a signed-out visitor to sign in, and back", async ({ request }) => {
    const response = await request.get("/account", { maxRedirects: 0 });
    expect([303, 307]).toContain(response.status());
    expect(response.headers().location).toBe("/login?next=/account");
  });

  test("/auth/callback without a valid code goes to sign in with a message", async ({ page }) => {
    await page.goto("/auth/callback?code=nope&next=//evil.example.com");
    await expect(page).toHaveURL(/\/login\?error=link$/);
    await expect(page.getByText("That link has expired or was already used.")).toBeVisible();
  });

  test("?next= can't send the visitor to another site", async ({ page }) => {
    await page.goto("/login?next=//evil.example.com");
    await expect(page.locator('input[name="next"]')).toHaveCount(0);
    await page.goto("/login?next=/staff/customers");
    await expect(page.locator('input[name="next"]')).toHaveValue("/staff/customers");
  });

  test("every link in the signed-out account menu leads to a page (no 404s)", async ({ page, request }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Account menu" }).click();
    const hrefs = await page.locator("header [id] a").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
    expect(hrefs).toEqual(["/login", "/register", "/help", "/privacy"]);
    for (const href of hrefs) expect((await request.get(href!)).status(), href!).toBe(200);
  });
});
