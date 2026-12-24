import { expect, openRoute, test } from "./fixtures";

test("shortlist persists two distinct selections across reload", async ({ page }) => {
  await openRoute(page, "/compare");
  const shelf = page.getByTestId("shortlist");
  await shelf.locator("summary").click();
  await shelf.getByRole("button", { name: /^加入 / }).first().click();
  await shelf.getByRole("button", { name: /^加入 / }).first().click();
  await page.reload();
  await shelf.locator("summary").click();
  await expect(shelf.locator("li")).toHaveCount(2);
  await expect(shelf.locator("a")).toHaveAttribute("href", /compare.*against=/);
});
