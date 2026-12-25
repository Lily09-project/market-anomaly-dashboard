import type { Overview, TwseMarket } from "../src/lib/types";
import { expect, expectAccessible, fetchJson, openRoute, test } from "./fixtures";

test("the stock page agrees with the exchange file and with the pages it links to", async ({ page }) => {
  const market = await fetchJson<TwseMarket>(page, "twse_market.json");
  await openRoute(page, "/stock?symbol=2330");
  const answer = page.getByTestId("page-answer");
  await expect(answer).toContainText(/近 1 年(上漲|下跌) [\d.]+%/);
  const total = (await page.getByTestId("total-return").innerText()).replace(/^[+-]/, "");
  await expect(answer).toContainText(total);

  const row = market.rows.find((r) => r[0] === "2330");
  const standing = page.getByTestId("standing");
  if (row?.[6]) await expect(standing).toContainText(`${row[6].toFixed(1)} 倍`);

  // Each angle opens its own page on the same stock.
  const checks = page.getByTestId("stock-checks").getByRole("link");
  const targets = await checks.evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  expect(targets.length).toBeGreaterThanOrEqual(5);
  for (const href of targets) expect(href).toMatch(/symbol=2330/);
  await expectAccessible(page);
});

test("the period moves the headline, the figures and the chart together", async ({ page }) => {
  const overview = await fetchJson<Overview>(page, "overview.json");
  await openRoute(page, "/stock?symbol=2330&period=all");
  await expect(page.getByTestId("page-answer")).toContainText(overview.dates[0]!);
  const close = overview.symbols.find((s) => s.symbol === "2330")!.close;
  const whole = ((close.at(-1)! / close[0]! - 1) * 100).toFixed(1);
  await expect(page.getByTestId("total-return")).toContainText(`${whole.replace("-", "")}%`);
  await page.getByRole("radio", { name: "近 1 年" }).check();
  await expect(page.getByTestId("page-answer")).toContainText("近 1 年");
});

test("a stock from the watchlist opens from the home page in one tap", async ({ page }) => {
  await openRoute(page, "/");
  await page.evaluate(() => localStorage.setItem("market:watch", JSON.stringify(["2330"])));
  await page.reload();
  const own = page.getByRole("region", { name: "查一檔股票" });
  await expect(own).toContainText("我的自選");
  await own.getByRole("link", { name: /^2330/ }).click();
  await expect(page).toHaveURL(/#\/stock\?symbol=2330/);
  await expect(page.locator("h1")).toHaveText("個股總覽");
});
