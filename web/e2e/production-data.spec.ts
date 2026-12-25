import type { ForecastData, Provenance } from "../src/lib/types";
import { expect, expectAccessible, fetchJson, openRoute, test } from "./fixtures";

const BASELINE = ["0050", "1301", "2308", "2317", "2330", "2382", "2412", "2454", "2881", "2882"];
const SYMBOL_COUNT = 251;

interface Twse {
  status: string;
  trade_date: string | null;
  symbols: Record<string, { close: number | null; cross_check: { match: boolean } | null }>;
}

interface Overview {
  dates: string[];
  symbols: { symbol: string; close: number[] }[];
}

test.describe("正式公開行情資料", () => {
  test("risk forecasts use dated closes and the approved model or its baseline", async ({ page }) => {
    const dataset = await fetchJson<ForecastData>(page, "forecast.json");
    expect(dataset.is_simulated).toBe(false);
    for (const market of ["tw", "us"] as const) {
      const result = dataset.volatility?.[market];
      expect(result?.rows.length).toBeGreaterThan(0);
      expect(result?.as_of).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(["har_ridge", "ewma"]).toContain(result?.status);
      if (result?.status === "har_ridge") {
        expect(result.backtest?.ci95[1]).toBeLessThanOrEqual(0);
      } else {
        expect(result?.rows.every((row) => row.volatility === row.baseline_volatility)).toBe(true);
      }
      await openRoute(page, market === "us" ? "/forecast?market=us" : "/forecast");
      await expect(page.getByRole("heading", { name: "風險預測" })).toBeVisible();
      const picker = page.getByRole("combobox", { name: "搜尋預測標的" });
      await expect(picker).toBeVisible();
      await expect(page.locator(".forecast-context time")).toHaveText(result!.as_of!);
      const symbol = result!.rows.at(-1)!;
      await picker.fill(symbol.symbol);
      await page.getByRole("option", { name: new RegExp(`^${symbol.symbol} `) }).click();
      await expect(page).toHaveURL(new RegExp(`symbol=${symbol.symbol}`));
      await expect(page.locator(".forecast-readings").first()).toContainText(symbol.name);
      await page.reload();
      await expect(picker).toHaveValue(`${symbol.symbol} ${symbol.name}`);
      await expect(page.getByRole("heading", { name: "樣本外回測" })).toBeVisible();
    }
    await openRoute(page, "/forecast?symbol=NOT-A-TICKER");
    await expect(page.getByText("NOT-A-TICKER 目前沒有波動預測")).toBeVisible();
    const picker = page.getByRole("combobox", { name: "搜尋預測標的" });
    await picker.fill("2330");
    await picker.press("Enter");
    await expect(page).toHaveURL(/symbol=2330/);
    await expect(page.locator(".forecast-readings").first()).toContainText("2330");
    await expectAccessible(page);
  });

  test("the public site renders verified FinMind data and its provenance", async ({ page }) => {
    const provenance = await fetchJson<Provenance>(page, "provenance.json");
    const overview = await fetchJson<Overview>(page, "overview.json");

    expect(provenance.provider).toBe("finmind");
    expect(provenance.data_source).toBe("FinMind public historical daily prices");
    expect(provenance.is_simulated).toBe(false);
    expect(provenance.price_basis?.kind).toBe("known_split_adjusted");
    expect(provenance.price_basis?.cash_dividends_reinvested).toBe(false);
    expect(provenance.trading_days).toBeGreaterThanOrEqual(400);
    const excluded = provenance.excluded_suspensions ?? [];
    const excludedCodes = excluded.map(item => item.symbol);
    const configuredSymbols = [...provenance.symbols, ...excludedCodes];
    expect(new Set(configuredSymbols).size).toBe(SYMBOL_COUNT);
    expect(configuredSymbols).toHaveLength(SYMBOL_COUNT);
    const analysedCount = provenance.symbols.length;
    for (const item of excluded) {
      expect(item.start <= provenance.range.end && provenance.range.end <= item.end).toBe(true);
    }
    if (excluded.length) {
      const forecasts = await fetchJson<ForecastData>(page, "forecast.json");
      expect(provenance.range.end).toBe(forecasts.volatility?.tw.as_of);
    }
    expect(provenance.symbols).toEqual(expect.arrayContaining(BASELINE));
    expect(provenance.source_quality).not.toBeNull();
    expect(provenance.source_quality!.source_row_count).toBe(
      provenance.source_quality!.usable_price_rows + provenance.source_quality!.excluded_no_trade_rows,
    );
    expect(overview.dates.length).toBe(provenance.trading_days);
    expect(overview.symbols.map((item) => item.symbol).sort()).toEqual(provenance.symbols.slice().sort());
    for (const item of overview.symbols) {
      expect(item.close).toHaveLength(overview.dates.length);
      expect(item.close.every((value) => Number.isFinite(value) && value > 0)).toBe(true);
    }

    const beforeSplit = overview.dates.indexOf("2025-06-10");
    const afterSplit = overview.dates.indexOf("2025-06-18");
    expect(beforeSplit).toBeGreaterThanOrEqual(0);
    expect(afterSplit).toBeGreaterThan(beforeSplit);
    const etf = overview.symbols.find((item) => item.symbol === "0050")!;
    // Official reference: 188.65 / 4 = 47.1625, not a 75% market loss.
    expect(etf.close[beforeSplit]).toBeCloseTo(47.1625, 3);
    expect(etf.close[afterSplit] / etf.close[beforeSplit]).toBeGreaterThan(0.8);
    expect(etf.close[afterSplit] / etf.close[beforeSplit]).toBeLessThan(1.2);
    // The TWSE snapshot is supplementary: it may be unavailable, but never simulated or mismatched.
    const twse = await fetchJson<Twse>(page, "twse.json");
    expect(["ok", "unavailable"]).toContain(twse.status);
    if (twse.status === "ok") {
      expect(Object.keys(twse.symbols)).toEqual(expect.arrayContaining(BASELINE));
      expect(configuredSymbols).toEqual(expect.arrayContaining(Object.keys(twse.symbols)));
      for (const [symbol, row] of Object.entries(twse.symbols)) {
        if (excludedCodes.includes(symbol)) expect(row.close).toBeNull();
        else expect(row.close).toBeGreaterThan(0);
        if (row.cross_check) expect(row.cross_check.match).toBe(true);
      }
    }

    const homeBacktestRequests: string[] = [];
    const recordBacktest = (request: { url(): string }) => {
      if (request.url().endsWith("/data/backtest.json")) homeBacktestRequests.push(request.url());
    };
    page.on("request", recordBacktest);
    await openRoute(page, "/");
    await expect(page.getByTestId("headline-finding")).toContainText(`${analysedCount} 檔合計`);
    await openRoute(page, "/stock");
    await expect(page.getByTestId("total-return")).toBeVisible();
    await expect(page.getByTestId(twse.status === "ok" ? "twse-cross-check" : "twse-unavailable")).toBeVisible();
    const selector = page.getByRole("combobox", { name: "標的", exact: true });
    const listbox = page.getByRole("listbox", { name: "標的" });
    await selector.click();
    await expect(listbox.getByRole("option")).toHaveCount(analysedCount);
    const sampled = provenance.symbols.find((symbol) => !BASELINE.includes(symbol))!;
    await selector.fill(sampled);
    await listbox.getByRole("option", { name: new RegExp(`^${sampled} `) }).click();
    await expect(page).toHaveURL(new RegExp(`symbol=${sampled}`));
    await selector.click();
    await selector.fill("2330");
    await selector.press("Enter");
    await expect(page).toHaveURL(/symbol=2330/);
    expect(homeBacktestRequests).toEqual([]);
    page.off("request", recordBacktest);
    await expectAccessible(page);

    await openRoute(page, `/backtest?symbol=${sampled}`);
    await expect(page.getByTestId("pbo")).toBeVisible();
    await expect(page.getByTestId("heat-oos")).toBeVisible();

    await openRoute(page, "/events");
    await expect(page.locator("figcaption", { hasText: /負向衝擊之後（\d+ 個事件，涵蓋 \d+ 個交易日）/ })).toBeVisible();
    await page.getByText("比較新舊方法的第 3 天 95% 區間", { exact: true }).click();
    await expect(page.getByText(/負向 · 按日期重抽.*逐事件重抽/)).toBeVisible();

    const market = await fetchJson<{ status: string; trade_date: string | null; rows: [string, string, number | null][] }>(page, "twse_market.json");
    expect(["ok", "unavailable"]).toContain(market.status);
    if (market.status === "ok") {
      expect(market.trade_date).toBe(twse.trade_date);
      expect(market.rows.length).toBeGreaterThan(900);
      const tsmc = market.rows.find((row) => row[0] === "2330");
      expect(tsmc?.[2]).toBe(twse.symbols["2330"]?.close);
      await openRoute(page, "/market?q=2330");
      const quotes = page.getByTestId("market-table");
      await expect(quotes.locator("tbody tr")).toHaveCount(1);
      await expect(quotes.getByRole("columnheader", { name: "代號" })).toHaveAttribute("aria-sort", "ascending");
      const filters = page.getByRole("region", { name: "篩選報價" });
      await filters.getByRole("combobox", { name: "排序", exact: true }).selectOption("change_pct");
      await filters.getByRole("radio", { name: "由大到小" }).check();
      await expect(quotes.getByRole("columnheader", { name: "漲跌幅" })).toHaveAttribute("aria-sort", "descending");
      await expect(quotes.locator("th[aria-sort]")).toHaveCount(1);
      await expectAccessible(page);
    }

    await openRoute(page, "/data");
    await expect(page.getByTestId("data-source")).toHaveText("FinMind 公開歷史日行情");
    await expect(page.getByTestId("integrity-summary")).toHaveText("10/10");
    await expect(page.getByRole("heading", { name: "價格還原基準" })).toBeVisible();
    await expectAccessible(page);
  });
});
