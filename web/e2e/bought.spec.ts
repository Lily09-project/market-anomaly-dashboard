import type { Overview } from "../src/lib/types";
import { expect, expectAccessible, fetchJson, openRoute, test } from "./fixtures";

const money = (value: number) => `${Math.round(value).toLocaleString("en-US")} 元`;

test("a single purchase is worth what the closes say, and settings live in the address", async ({ page }) => {
  const { dates, symbols } = await fetchJson<Overview>(page, "overview.json");
  const close = symbols.find((s) => s.symbol === "2330")!.close;
  const start = dates.length - 400;
  await openRoute(page, `/bought?symbol=2330&start=${dates[start]}&amount=50000`);
  const facts = page.getByTestId("bought-facts");
  await expect(facts).toContainText(money((50_000 * close.at(-1)!) / close[start]!));
  await expect(page.getByTestId("bought-answer")).toContainText("5 萬元變成");
  await expect(facts).toContainText("同樣的錢買 0050");
  await expectAccessible(page);

  // The earliest day, then a new amount: both reach the address and the figures.
  await page.getByRole("button", { name: "最早" }).click();
  await expect(page.getByRole("button", { name: "最早" })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("金額（元）").fill("200000");
  await expect(page).toHaveURL(new RegExp(`start=${dates[0]}&amount=200000`));
  await expect(facts).toContainText(money((200_000 * close.at(-1)!) / close[0]!));
  await page.reload();
  await expect(facts).toContainText(money((200_000 * close.at(-1)!) / close[0]!));
});

test("buying every month counts one purchase per month and drops the other plan's amount", async ({ page }) => {
  const { dates } = await fetchJson<Overview>(page, "overview.json");
  await openRoute(page, `/bought?symbol=2330&start=${dates[0]}&amount=300000`);
  await page.getByRole("radio", { name: "每月買一次" }).check();
  await expect(page.getByLabel("每月金額（元）")).toHaveValue("10000");
  const months = new Set(dates.map((d) => d.slice(0, 7))).size;
  await expect(page.getByTestId("bought-facts")).toContainText(`${months} 次，共 ${money(months * 10_000)}`);
  await expect(page.getByTestId("bought-spread").locator("tbody tr")).not.toHaveCount(0);
});

test("0050 is not compared with itself, and a day without a later close is explained", async ({ page }) => {
  const { dates } = await fetchJson<Overview>(page, "overview.json");
  await openRoute(page, "/bought?symbol=0050");
  await expect(page.getByTestId("bought-facts")).toBeVisible();
  await expect(page.getByTestId("bought-facts")).not.toContainText("同樣的錢買");
  await openRoute(page, `/bought?symbol=0050&start=${dates.at(-1)}`);
  await expect(page.getByText("這天之後沒有收盤價可以計算")).toBeVisible();
  await expectAccessible(page);
});

test("the home page and the stock page both lead here", async ({ page }) => {
  await openRoute(page, "/");
  await page.getByRole("link", { name: "如果當時買了台積電" }).click();
  await expect(page.locator("h1")).toHaveText("如果當時買了");
  await openRoute(page, "/stock?symbol=0050");
  await page.getByRole("link", { name: "如果當時買了，現在值多少？" }).click();
  await expect(page).toHaveURL(/#\/bought\?symbol=0050/);
});
