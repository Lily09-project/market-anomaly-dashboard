import { expect, openRoute, test } from "./fixtures";

// Laptops show every page in the left sidebar. The badge is given the longest
// production label so sample data cannot hide an overflow that only shows with
// "FinMind 日資料". The page starts right of the sidebar and never under it.
const WIDTHS = [1024, 1100, 1280, 1440];

test("the sidebar navigation fits beside the page on laptop widths", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-dark", "viewport is set by the test; one project is enough");
  await openRoute(page, "/");
  await page.locator("[data-testid=data-badge]").evaluate((badge) => {
    badge.textContent = "FinMind 日資料";
  });
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    const fit = await page.evaluate(() => {
      const header = document.querySelector<HTMLElement>(".site-header")!;
      const main = document.querySelector<HTMLElement>("main")!;
      const links = Array.from(header.querySelectorAll<HTMLElement>(".nav-group a"));
      return {
        overflow: header.scrollWidth - header.clientWidth,
        visible: links.filter((link) => link.getBoundingClientRect().width > 0).length,
        total: links.length,
        gap: main.getBoundingClientRect().left - header.getBoundingClientRect().right,
      };
    });
    expect(fit.overflow, `sidebar overflow at ${width}px`).toBeLessThanOrEqual(0);
    expect(fit.visible, `sidebar links at ${width}px`).toBe(fit.total);
    expect(fit.gap, `main clears the sidebar at ${width}px`).toBeGreaterThanOrEqual(0);
  }
});

test("the phone tab bar stays on screen and leaves the footer readable", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "phone layout only");
  await openRoute(page, "/");
  const bar = page.getByRole("navigation", { name: "主要頁面" });
  const box = (await bar.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(844 + 1);
  await page.locator(".site-footer").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const covered = await page.evaluate(() => {
    const links = document.querySelector(".footer-links")!.getBoundingClientRect();
    const nav = document.querySelector(".site-nav")!.getBoundingClientRect();
    return links.bottom > nav.top + 1;
  });
  expect(covered).toBe(false);
});
