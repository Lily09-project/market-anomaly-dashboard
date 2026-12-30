import { expect, openRoute, test } from "./fixtures";

test("summary, allocation, watch filtering and returns", async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem("market:watch", JSON.stringify(["2330","0050"]));
    localStorage.setItem("market:holdings", JSON.stringify(["2330|10|20"]));
  });
  await openRoute(page,"/");
  await expect(page.getByRole("region",{name:"盤勢摘要"})).toContainText("漲跌家數差");
  await openRoute(page,"/watch");
  await page.getByLabel("自選搜尋").fill("2330");
  await expect(page.getByTestId("watch-table").locator("tbody tr")).toHaveCount(1);
  await page.getByLabel("自選搜尋").fill("not-listed");
  await expect(page.getByText("沒有符合條件的自選標的。")).toBeVisible();
  await openRoute(page,"/holdings");
  await expect(page.locator(".allocation-ring")).toContainText("100.0%");
  await openRoute(page,"/stock?symbol=2330");
  await expect(page.getByRole("region",{name:"多期報酬"}).locator("dd")).toHaveCount(5);
});

test("tile search and side by side strategy settings", async ({page}) => {
  await openRoute(page,"/heatmap");
  const search = page.getByLabel("定位圖中標的");
  await search.fill("not-listed");
  await expect(page.getByText("目前圖中找不到此標的。")).toBeVisible();
  const tile = page.getByTestId("heatmap").locator("a").first();
  const symbol = (await tile.getAttribute("href"))!.match(/\d{4,}/)![0]!;
  await search.fill(symbol);
  await page.getByRole("button",{name:"定位 " + symbol}).click();
  await expect(tile).toBeFocused();
  await openRoute(page,"/lab");
  await page.getByRole("button",{name:"記下 A 組"}).click();
  await page.getByRole("combobox",{name:"規則",exact:true}).selectOption("momentum");
  await expect(page.getByRole("region",{name:"兩組策略績效"}).locator("tbody tr")).toHaveCount(2);
  await page.getByRole("button",{name:"清除 A 組"}).click();
  await expect(page.getByRole("region",{name:"兩組策略績效"})).toHaveCount(0);
});
