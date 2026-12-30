import { expect, openRoute, test } from "./fixtures";

test("wide table follows buttons, keyboard, direct scrolling and resizing", async ({ page }) => {
  await openRoute(page, "/data");
  const region = page.getByRole("region", { name: "完整性檢查結果", exact: true });
  const controls = page.getByRole("group", { name: "完整性檢查結果橫向捲動" });
  await expect(region).toBeVisible();
  const url = page.url();
  const style = await page.addStyleTag({ content: '[data-testid="integrity-table"] { min-width: 250% }' });
  const left = controls.getByRole("button", { name: "向左捲動" });
  const right = controls.getByRole("button", { name: "向右捲動" });
  await expect(left).toBeDisabled();
  await right.press("Enter");
  await expect(left).toBeEnabled();
  await expect(right).toBeEnabled();
  await right.click();
  await expect(right).toBeDisabled();
  await expect.poll(() => region.evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft)).toBeLessThanOrEqual(1);
  await left.click();
  await expect(right).toBeEnabled();
  await region.evaluate((el) => { el.scrollLeft = 0; });
  await expect(left).toBeDisabled();
  await style.evaluate((el) => el.parentNode?.removeChild(el));
  await page.addStyleTag({ content: '[data-testid="integrity-table"] { width: 100%; min-width: 0; table-layout: fixed } [data-testid="integrity-table"] * { overflow-wrap: anywhere; white-space: normal; min-width: 0 }' });
  await expect(controls).toHaveCount(0);
  await expect(page).toHaveURL(url);
});
