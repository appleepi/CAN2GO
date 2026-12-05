/**
 * Accessibility pass on the production build (plan §11, §13 Phase 7): axe-core
 * WCAG 2.1 A/AA rules on every public page at 360 and 1280 px, the skip link,
 * visible keyboard focus and labelled sign-in / registration fields.
 */
import { expect, test } from "@playwright/test";
import { PUBLIC_PAGES, expectNoAxeViolations } from "./phase7-pages";
import { waitForFonts } from "./helpers";

for (const p of PUBLIC_PAGES) {
  for (const width of [360, 1280]) {
    test(`axe: ${p.path} at ${width} px has no WCAG A/AA violations`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const response = await page.goto(p.path);
      expect(response?.status()).toBe(p.status ?? 200);
      await waitForFonts(page);
      await expectNoAxeViolations(page, `${p.path} at ${width}`);
    });
  }
}

test("the skip link is the first stop and moves focus past the header", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/help");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
});

test("every field on sign-in and registration has a label (keyboard users and screen readers)", async ({ page }) => {
  for (const path of ["/login", "/register", "/forgot-password"]) {
    await page.goto(path);
    const unlabelled = await page.evaluate(() =>
      [...document.querySelectorAll("input:not([type=hidden]), select, textarea")]
        .filter((el) => {
          const input = el as HTMLInputElement;
          const byLabel = input.labels && input.labels.length > 0;
          return !byLabel && !el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby");
        })
        .map((el) => (el as HTMLInputElement).name),
    );
    expect(unlabelled, path).toEqual([]);
  }
});

test("keyboard focus is always visible on the registration form", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/register");
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    const focus = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const st = getComputedStyle(el);
      const ring = (st.outlineStyle !== "none" && parseFloat(st.outlineWidth) > 0) || (st.boxShadow && st.boxShadow !== "none");
      return { tag: el.tagName, text: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30), ring };
    });
    if (!focus) continue;
    expect(focus.ring, `no visible focus on ${focus.tag} "${focus.text}"`).toBe(true);
  }
});
