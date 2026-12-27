import { expect, fetchJson, openRoute, test } from "./fixtures";
import type { Backtest, Overview, Summary, TwseMarket } from "../src/lib/types";

test("the lab reproduces the exported full-period Sharpe ratios", async ({ page }) => {
  // Same rule, same 10 bp cost, two implementations: Python for the export, TypeScript in the browser.
  const [overview, backtest] = [await fetchJson<Overview>(page, "overview.json"), await fetchJson<Backtest>(page, "backtest.json")];
  const symbol = overview.symbols.find((s) => !s.is_control)!.symbol;
  const result = backtest.symbols[symbol]!;
  for (const cell of [0, result.best_is, result.grid.length - 1]) {
    const [fast, slow] = result.grid[cell]!;
    await openRoute(page, `/lab?symbol=${symbol}&fast=${fast}&slow=${slow}&fee=10`);
    const shown = page.getByTestId("lab-metrics").locator("tbody tr").first().locator("td").nth(3);
    await expect(shown).toHaveText(result.full_sharpe[cell]!.toFixed(2).replace("-0.00", "0.00"));
  }
});

test("lab settings live in the address and invalid ones explain themselves", async ({ page }) => {
  await openRoute(page, "/lab");
  await page.getByLabel("短均線（日）").fill("5");
  await expect(page).toHaveURL(/fast=5/);
  await page.getByLabel("規則").selectOption("momentum");
  await expect(page.getByLabel("短均線（日）")).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("規則")).toHaveValue("momentum");
  await openRoute(page, "/lab?fast=60&slow=20");
  await expect(page.getByText("這組設定無法試算")).toBeVisible();
});

test("a lab number can be typed digit by digit and stepped with the arrow keys", async ({ page }) => {
  await openRoute(page, "/lab");
  const field = page.getByLabel("短均線（日）");
  await field.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("35");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("35");
  await expect(page).toHaveURL(/fast=35/);
  for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowUp");
  await expect(page).toHaveURL(/fast=38/);
  // Leaving a value outside the limits restores the one in use.
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("999");
  await field.blur();
  await expect(field).toHaveValue("99");
  await expect(page).toHaveURL(/fast=99/);
});

test("risk page follows the window, benchmark and symbol", async ({ page }) => {
  await openRoute(page, "/risk");
  const vol = page.getByTestId("risk-vol");
  await expect(vol).toHaveText(/%$/);
  const before = await vol.textContent();
  await page.getByRole("radio", { name: "250 日" }).check();
  await expect(page).toHaveURL(/window=250/);
  await expect(vol).not.toHaveText(before!);
  await expect(page.getByTestId("risk-episodes").locator("tbody tr").first()).toBeVisible();
  // The state table must account for every daily return.
  const overview = await fetchJson<Overview>(page, "overview.json");
  const days = await page.getByTestId("risk-states").locator("tbody tr td:nth-child(2)").allTextContents();
  expect(days.reduce((sum, text) => sum + Number(text), 0)).toBe(overview.dates.length - 1);
});

test("every page states a conclusion that agrees with the figures below it", async ({ page }) => {
  await openRoute(page, "/");
  const { rows } = await fetchJson<TwseMarket>(page, "twse_market.json");
  const up = rows.filter((r) => (r[4] ?? 0) > 0).length, down = rows.filter((r) => (r[4] ?? 0) < 0).length;
  await expect(page.getByTestId("cover-verdict")).toContainText(`${up.toLocaleString("en-US")} 檔上漲、${down.toLocaleString("en-US")} 檔下跌`);
  const { symbols } = await fetchJson<Summary>(page, "summary.json");
  const real = symbols.filter((s) => !s.is_control);
  const losing = real.filter((s) => s.oos_sharpe_stitched < s.buy_hold_sharpe_oos).length;
  await expect(page.getByTestId("losing-finding").locator(".dot-field")).toHaveAttribute("aria-label", `${real.length} 檔中 ${losing} 檔輸給買進持有`);

  const answer = page.getByTestId("page-answer");
  await openRoute(page, "/regimes?symbol=2330");
  const run = (await page.getByTestId("current-run").innerText()).match(/\d+/)![0];
  await expect(answer).toContainText(new RegExp(`已經 ${run} 個交易日|看不出不同狀態`));
  await openRoute(page, "/backtest?symbol=2330");
  await expect(answer).toContainText(/到樣本外排第 \d+|有效資料不足/);
  await openRoute(page, "/stress?symbol=2330");
  await expect(page.getByTestId("var95")).toBeVisible();
  await expect(answer).toContainText((await page.getByTestId("var95").innerText()).startsWith("-") ? "沒有虧損" : await page.getByTestId("var95").innerText());
  for (const path of ["/stock", "/events", "/lab", "/risk", "/market", "/forecast", "/compare", "/snapshot", "/data"]) {
    await openRoute(page, path);
    await expect(answer.getByRole("heading")).not.toBeEmpty();
    await expect(answer).not.toContainText(/NaN|undefined|Infinity/);
  }
});

test("research presets reload the original dates and rules after refresh", async ({ page }) => {
  await openRoute(page, "/lab?symbol=2330&rule=momentum&slow=30&fee=15");
  await page.getByText("研究設定 · 0／8").click();
  await page.getByLabel("研究設定名稱").fill("動能研究");
  await page.getByRole("button", { name: "保存研究設定" }).click();
  await openRoute(page, "/lab?symbol=0050");
  await page.reload();
  await page.getByText("研究設定 · 1／8").click();
  await page.getByRole("button", { name: "載入 動能研究" }).click();
  const params = new URLSearchParams(new URL(page.url()).hash.split("?")[1]);
  expect(params.get("symbol")).toBe("2330");
  expect(params.get("slow")).toBe("30");
  expect(params.get("fee")).toBe("15");
  expect(params.get("start")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});
