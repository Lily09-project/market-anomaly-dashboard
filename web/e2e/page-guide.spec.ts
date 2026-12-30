import { expect, openRoute, test } from "./fixtures";

test("page guide jumps by keyboard and returns without changing the URL", async ({ page }) => {
  await openRoute(page, "/");
  const main = page.locator("#main");
  await expect(main.locator("h2:visible").first()).toBeVisible();
  const url = page.url();
  const guide = page.getByRole("navigation", { name: "頁內導覽" });
  const toggle = guide.getByRole("button", { name: "本頁章節" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const option = guide.locator("li button").first();
  const text = await option.innerText();
  await option.press("Enter");
  await expect(main.locator("h2:focus")).toHaveText(text);
  await expect(main.locator("h2:focus")).toBeInViewport();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await guide.getByRole("button", { name: "回到頁首" }).click();
  await expect(main).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page).toHaveURL(url);
});

test("page guide handles missing and replaced headings", async ({ page }) => {
  await openRoute(page, "/");
  const guide = page.getByRole("navigation", { name: "頁內導覽" });
  await expect(page.locator("#main h2:visible").first()).toBeVisible();
  await guide.getByRole("button", { name: "本頁章節" }).click();
  await page.addStyleTag({ content: "#main h2 {display:none !important}" });
  await guide.locator("li button").first().click();
  await expect(guide.getByRole("status")).toContainText("沒有可跳轉");
  await guide.getByRole("button", { name: "本頁章節" }).click();
  await expect(guide.getByRole("status")).toHaveCount(0);
});

test("a chapter jump preserves the current selection", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("market:holdings", JSON.stringify(["2330|10|20"])));
  await openRoute(page, "/holdings");
  const picker = page.getByLabel("依市值查看");
  await picker.selectOption("1");
  const value = await picker.inputValue();
  const guide = page.getByRole("navigation", { name: "頁內導覽" });
  await guide.getByRole("button", { name: "本頁章節" }).click();
  const url = page.url();
  await guide.locator("li button").first().click();
  await expect(picker).toHaveValue(value);
  await expect(page).toHaveURL(url);
  await expect(page.locator("#main h2:focus")).toBeInViewport();
});
