import { expect, test } from "./fixtures";
import type { Page } from "@playwright/test";

/** Hold back the app's script; the returned function lets it through. */
async function holdScript(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("./", { waitUntil: "commit" });
  await expect(page.locator("[data-prerendered] h1")).toBeVisible();
  return () => release();
}

test("figures, menu and links are there before the script, and words typed early are kept", async ({ page }) => {
  const release = await holdScript(page);
  await expect(page.getByTestId("cover-verdict")).toContainText("檔上漲");
  await expect(page.locator(".lookup-list a").first()).toBeVisible();
  const box = page.getByRole("combobox");
  await box.fill("2330");
  release();
  await expect(page.locator("[data-prerendered]")).toHaveCount(0);
  await expect(box).toHaveValue("2330");
  await expect(box).toBeFocused();
  await page.getByRole("option").first().click();
  await expect(page).toHaveURL(/#\/stock\?symbol=2330/);
});

test("a menu link followed before the script opens that page", async ({ page }) => {
  const release = await holdScript(page);
  await page.getByRole("navigation", { name: "主要頁面" }).getByRole("link", { name: "全市場" }).click();
  await expect(page).toHaveURL(/#\/market/);
  release();
  await expect(page.locator("main h1")).toContainText("全市場");
  await expect(page.locator("[data-prerendered]")).toHaveCount(0);
});

test("a button tapped before the script answers as soon as it is here", async ({ page }) => {
  const release = await holdScript(page);
  await page.getByRole("button", { name: "切換成淺色" }).click();
  release();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("a reader's own watchlist is never preceded by the usual symbols", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("market:watch", '["0050"]'));
  const release = await holdScript(page);
  await expect(page.locator(".lookup-list")).toBeHidden();
  release();
  await expect(page.locator(".lookup-list")).toContainText("我的自選");
  await expect(page.locator(".lookup-list")).toBeVisible();
});
