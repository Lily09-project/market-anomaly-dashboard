import type { TwseMarket } from "../src/lib/types";
import { expect, expectAccessible, fetchJson, openNavigation, openRoute, test } from "./fixtures";

test("the heat map sizes stocks by turnover, colours them by the day's change and opens each one", async ({ page }) => {
  await openRoute(page, "/heatmap");
  const { rows } = await fetchJson<TwseMarket>(page, "twse_market.json");
  const map = page.getByTestId("heatmap");
  const tiles = map.getByRole("link");
  const phone = (await map.boundingBox())!.width < 600;
  await expect(tiles.first()).toBeVisible();
  // Every stock that is large enough to press, up to 60, or 40 on a phone.
  const traded = rows.filter((r) => (r[5] ?? 0) > 0).sort((a, b) => b[5]! - a[5]!), count = await tiles.count();
  const most = Math.min(traded.length, phone ? 40 : 60);
  expect(count).toBeLessThanOrEqual(most);
  expect(count).toBeGreaterThan(most * 0.7);
  const sides = await tiles.evaluateAll((links) => links.map((a) => { const box = a.getBoundingClientRect(); return Math.min(box.width, box.height); }));
  expect(Math.min(...sides)).toBeGreaterThanOrEqual(23.9);
  const ranked = traded.slice(0, count);
  const frame = (await map.boundingBox())!;
  const total = ranked.reduce((sum, r) => sum + r[5]!, 0);
  for (const i of [0, 1, ranked.length - 1]) {
    const [code, , , , change, value] = ranked[i]!;
    const tile = page.getByRole("link", { name: new RegExp(`^${code}.+成交`) });
    const box = (await map.locator("li", { has: tile }).boundingBox())!;
    expect((box.width * box.height) / (frame.width * frame.height)).toBeCloseTo(value! / total, 2);
    const shown = Number((change! * 100).toFixed(2));
    expect(Math.sign(Number(await tile.getAttribute("data-level")))).toBe(Math.sign(shown));
  }
  const up = ranked.filter((r) => Number((r[4]! * 100).toFixed(2)) > 0).length, down = ranked.filter((r) => Number((r[4]! * 100).toFixed(2)) < 0).length;
  await expect(page.getByTestId("heat-headline")).toHaveText(`成交最多的 ${ranked.length} 檔，${up} 檔上漲、${down} 檔下跌`);
  await expectAccessible(page);

  await page.locator("label", { hasText: "ETF" }).click();
  await expect(page).toHaveURL(/#\/heatmap\?kind=etf$/);
  await expect(map.getByRole("link", { name: /^(?!00)/ })).toHaveCount(0);
  await page.getByText(/^以表格檢視成交最多的/).click();
  await expect(page.getByTestId("heat-table").getByRole("row").nth(1)).toContainText(ranked.find((r) => r[0].startsWith("00"))![0]);

  await tiles.first().click();
  await expect(page).toHaveURL(/#\/(stock\?symbol=|market\?q=)/);
});

test("the heat map is one tap away from the menu and the home page, and saves as a picture", async ({ page }) => {
  await openRoute(page, "/");
  await page.getByTestId("leaders").getByRole("link", { name: "看盤面熱力圖" }).click();
  await expect(page.getByRole("heading", { name: "盤面熱力圖", level: 1 })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "存成圖片" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^heatmap-\d{4}-\d{2}-\d{2}\.png$/);
  await openRoute(page, "/market");
  await openNavigation(page);
  await page.getByRole("link", { name: "盤面熱力圖" }).first().click();
  await expect(page).toHaveURL(/#\/heatmap$/);
});

test("without the exchange file the heat map says so", async ({ page, watch }) => {
  await page.route("**/data/twse_market.json", (route) => route.abort());
  await openRoute(page, "/heatmap");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByTestId("heatmap")).toHaveCount(0);
  // The failed download is the point of this test.
  watch.errors.length = 0;
});
