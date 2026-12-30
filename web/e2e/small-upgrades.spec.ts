import { expect, openRoute, test } from "./fixtures";

test("home holdings data starts hidden and can be revealed", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("market:holdings", JSON.stringify(["2330|10|20"]));
    localStorage.setItem("market:watch", JSON.stringify(["2330"]));
  });
  await openRoute(page, "/");
  const home = page.getByRole("region", { name: "我的市場首頁" });
  await expect(home.getByRole("link", { name: /2330/ })).toBeVisible();
  await expect(home.getByText(/已估價市值/)).toHaveCount(0);
  await home.getByRole("button", { name: "顯示持股摘要" }).click();
  await expect(home.getByText(/已估價市值/)).toBeVisible();
  await page.reload();
  await expect(home.getByText(/已估價市值/)).toHaveCount(0);
});

test("single priced holding has full concentration and a volatility reading", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("market:holdings", JSON.stringify(["2330|10|20"])));
  await openRoute(page, "/holdings");
  await expect(page.getByRole("region", { name: "持股集中度" })).toContainText(/100(?:\.0+)?%/);
  await expect(page.getByTestId("holding-trend")).toContainText(/年化波動度\s*[\d.]+%/);
});

test("named filter survives reload and restores its search", async ({ page }) => {
  await openRoute(page, "/market?q=2330");
  await page.getByText("保存的篩選條件", { exact: true }).click();
  await page.getByLabel("條件名稱").fill("臺積電");
  await page.getByRole("button", { name: "儲存篩選" }).click();
  await expect(page.getByText("已保存目前篩選。")).toBeVisible();
  await openRoute(page, "/market?q=0050");
  const toggle = page.getByText("保存的篩選條件", { exact: true });
  const apply = page.getByRole("button", { name: "套用 臺積電" });
  if (!(await apply.isVisible())) await toggle.click();
  await apply.click();
  await expect(page).toHaveURL(/q=2330/);
  await page.getByRole("button", { name: "移除 臺積電" }).click();
  await expect(apply).toHaveCount(0);
});
