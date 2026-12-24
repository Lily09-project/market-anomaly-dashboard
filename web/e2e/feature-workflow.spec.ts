import type { Locator, Page } from "@playwright/test";
import { expect, openRoute, test } from "./fixtures";

async function pickSymbol(page: Page, field: Locator, symbol: string) {
  if (await field.evaluate((element) => element instanceof HTMLSelectElement)) {
    await field.selectOption(symbol);
  } else {
    await field.fill(symbol);
    await page.getByRole("option", { name: new RegExp(`^${symbol} `) }).click();
  }
}

const symbolValue = (symbol: string) => new RegExp(`^${symbol}( |$)`);

test("標的比較 keeps settings after reload", async ({ page }) => {
  await openRoute(page, "/compare");
  await expect(page.getByRole("heading", { name: "標的比較" })).toBeVisible();
  await pickSymbol(page, page.getByRole("combobox", { name: "標的 A", exact: true }), "2330");
  await pickSymbol(page, page.getByRole("combobox", { name: "標的 B", exact: true }), "2330");
  await expect(page).toHaveURL(/against=2330/);
  await page.reload();
  await expect(page.getByRole("combobox", { name: "標的 B", exact: true })).toHaveValue(symbolValue("2330"));
  const tradingDay = page.getByRole("slider", { name: "查看交易日" });
  const values = page.getByTestId("compare-trading-day-values");
  const latest = await tradingDay.getAttribute("aria-valuetext");
  await tradingDay.press("Home");
  await expect(tradingDay).toHaveValue("0");
  await expect(values.locator("time")).toHaveText((await tradingDay.getAttribute("aria-valuetext"))!);
  await expect(values).toContainText("100.00");
  await expect(values).toContainText("0.00 個百分點");
  await expect(tradingDay).not.toHaveAttribute("aria-valuetext", latest!);
  await tradingDay.press("End");
  await expect(tradingDay).toHaveAttribute("aria-valuetext", latest!);
  await expect(values.locator("time")).toHaveText(latest!);
  const downloadReady = page.waitForEvent("download");
  await page.getByRole("button", { name: "下載比較 CSV" }).click();
  expect((await downloadReady).suggestedFilename()).toBe("market-2330-2330.csv");
});

test("comparison links restore the selected session and swapping keeps that date", async ({ page }) => {
  await openRoute(page, "/compare?symbol=0050&against=2330&period=1y");
  const tradingDay = page.getByRole("slider", { name: "查看交易日" });
  await tradingDay.press("Home");
  const date = await tradingDay.getAttribute("aria-valuetext");
  await page.getByRole("link", { name: "開啟這一天的分享連結" }).click();
  await expect(page).toHaveURL(/date=\d{4}-\d{2}-\d{2}/);
  await page.reload();
  await expect(tradingDay).toHaveAttribute("aria-valuetext", date!);
  await page.getByRole("button", { name: "交換標的 A／B" }).click();
  await expect(page.getByRole("combobox", { name: "標的 A", exact: true })).toHaveValue(symbolValue("2330"));
  await expect(page.getByRole("combobox", { name: "標的 B", exact: true })).toHaveValue(symbolValue("0050"));
  await expect(tradingDay).toHaveAttribute("aria-valuetext", date!);
});

test("a third symbol joins the comparison, its link and its CSV, and can be removed", async ({ page }) => {
  await openRoute(page, "/compare?symbol=0050&against=2330&period=1y");
  await page.getByText("加入第三檔標的", { exact: true }).click();
  await pickSymbol(page, page.getByRole("combobox", { name: "標的 C（選填）", exact: true }), "2317");
  await expect(page).toHaveURL(/also=2317/);
  const stats = page.getByRole("region", { name: "標的統計比較" });
  await expect(stats.getByRole("row")).toHaveCount(4);
  await expect(page.getByTestId("compare-trading-day-values")).toContainText("2317");
  await expect(page.locator(".compare-readings dd")).toHaveCount(3);
  await expect(page.getByRole("link", { name: "開啟這一天的分享連結" })).toHaveAttribute("href", /also=2317/);
  const downloadReady = page.waitForEvent("download");
  await page.getByRole("button", { name: "下載比較 CSV" }).click();
  expect((await downloadReady).suggestedFilename()).toBe("market-0050-2330-2317.csv");
  await page.getByRole("button", { name: "移除標的 C" }).click();
  await expect(page).not.toHaveURL(/also=/);
  await expect(stats.getByRole("row")).toHaveCount(3);
  await expect(page.getByText("加入第三檔標的", { exact: true })).toBeFocused();
  await expect(page.getByRole("combobox", { name: "標的 C（選填）" })).toBeHidden();
});

test("? opens the keyboard shortcut reference and Esc closes it", async ({ page }) => {
  await openRoute(page, "/");
  await page.locator("body").press("?");
  const dialog = page.getByRole("dialog", { name: "鍵盤快捷鍵" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("跳到標的搜尋");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "鍵盤快捷鍵" }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "關閉" }).click();
  await expect(dialog).toBeHidden();
});

test("fixed windows and a sell tax can be exported independently of the main backtest", async ({ page }) => {
  await page.goto("/#/backtest?symbol=2330");
  const pbo = page.getByTestId("pbo");
  const original = await pbo.innerText();
  await page.getByTestId("cost-details").locator("summary").click();
  await page.getByRole("combobox", {name:"均線策略", exact:true}).selectOption("0");
  await page.getByLabel("賣出稅（基點）").fill("15");
  await expect(page.getByRole("columnheader", { name: "ES 95%" })).toBeVisible();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", {name:"下載情境報告"}).click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe("backtest-scenario.json");
  await expect(pbo).toHaveText(original);
});
