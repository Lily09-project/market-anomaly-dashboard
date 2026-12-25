import { createHash } from "node:crypto";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, expectAccessible, fetchJson, openNavigation, openRoute, test } from "./fixtures";
import type { Backtest, Manifest, Overview as MarketOverview, MarketRow, Summary, TwseMarket } from "../src/lib/types";

interface Overview {
  dates: string[];
  symbols: { symbol: string; close: number[] }[];
}

test("unrankable backtests are shown as insufficient evidence on the home and backtest pages", async ({ page }) => {
  const manifest = await fetchJson<Manifest>(page, "manifest.json");
  const overview = await fetchJson<MarketOverview>(page, "overview.json");
  const backtest = await fetchJson<Backtest>(page, "backtest.json");
  const summary = await fetchJson<Summary>(page, "summary.json");
  const analysed = overview.symbols.find((item) => !item.is_control && backtest.symbols[item.symbol])!;
  for (const result of Object.values(overview.backtest_summary ?? {})) result.pbo = null;
  for (const item of summary.symbols) item.pbo = null;
  for (const result of Object.values(backtest.symbols)) {
    result.pbo = null;
    result.pbo_tied_share = 1;
    result.logits = [];
  }
  for (const [name, data] of [["summary.json", summary], ["overview.json", overview], ["backtest.json", backtest]] as const) {
    const body = JSON.stringify(data);
    manifest.files[name] = createHash("sha256").update(body).digest("hex");
    await page.route(`**/data/${name}`, (route) => route.fulfill({ contentType: "application/json", body }));
  }
  await page.route("**/data/manifest.json", (route) => route.fulfill({ json: manifest }));

  await openRoute(page, "/");
  await expect(page.getByTestId("headline-finding").getByRole("heading")).toHaveText("資料不足以判斷");
  await openRoute(page, `/stock?symbol=${analysed.symbol}`);
  await expect(page.getByTestId("stock-checks")).toContainText("資料不足");
  await openRoute(page, `/backtest?symbol=${analysed.symbol}`);
  await expect(page.getByRole("region", { name: "過度擬合檢定" })).toContainText("資料不足以判斷");
  await expect(page.getByText("無法區分策略的切分占 100.0%", { exact: false })).toBeVisible();
  await expect(page.getByText("高度過擬合", { exact: true })).toHaveCount(0);
});

test.describe("F1 標的總覽", () => {
  test("switching symbol and period updates the summary and the URL", async ({ page }) => {
    await openRoute(page, "/");
    await expect(page.getByTestId("headline-finding")).toContainText("檔");
    await expect(page.getByRole("navigation", { name: "第一次來？照這個順序看" }).getByRole("link")).toHaveCount(4);
    await page.getByRole("combobox", { name: "查一檔股票" }).fill("0050");
    await page.getByRole("option", { name: /^0050/ }).click();
    await expect(page).toHaveURL(/#\/stock\?symbol=0050/);
    await expect(page.locator("h1")).toHaveText("個股總覽");
    await expect(page.getByRole("radio", { name: "近 1 年" })).toBeChecked();
    const total = page.getByTestId("total-return");
    const before = await total.innerText();
    await page.getByRole("radio", { name: /2330/ }).check();
    await expect(page).toHaveURL(/symbol=2330/);
    await expect(total).not.toHaveText(before);
    await expect(page.getByRole("figure").first()).toContainText("2330");
    await page.getByRole("radio", { name: "全部" }).check();
    await expect(page).toHaveURL(/period=all/);
    await page.reload();
    await expect(page.getByRole("radio", { name: "全部" })).toBeChecked();
    await expect(page.getByRole("radio", { name: /2330/ })).toBeChecked();
    await page.getByRole("radio", { name: /RANDOM/ }).check();
    await expect(page.getByTestId("control-notice")).toBeVisible();
    await expectAccessible(page);
  });

  test("the exchange snapshot panel is labelled as a preview and skips the control", async ({ page }) => {
    // An address shared before the stock page existed still opens the same stock.
    await openRoute(page, "/?symbol=2330");
    await expect(page.locator("h1")).toHaveText("個股總覽");
    const panel = page.getByTestId("twse-panel");
    await expect(panel.getByTestId("twse-sample")).toBeVisible();
    await expect(panel.getByTestId("twse-cross-check")).toHaveText("與 FinMind 收盤一致");
    await expect(panel.getByRole("figure")).toContainText("加權指數");
    await page.getByRole("radio", { name: /RANDOM/ }).check();
    await expect(panel).toContainText("隨機漫步對照組");
    await expectAccessible(page);
  });
});

test.describe("F2 市場狀態", () => {
  test("shows three states, a valid transition matrix and the accuracy against the truth", async ({ page }) => {
    await openRoute(page, "/regimes?symbol=0050");
    await expect(page.getByTestId("state-card")).toHaveCount(3);
    const accuracy = Number((await page.getByTestId("accuracy").innerText()).replace("%", ""));
    expect(accuracy).toBeGreaterThanOrEqual(80);
    const rows = page.getByTestId("transition-table").locator("tbody tr");
    await expect(rows).toHaveCount(3);
    for (let i = 0; i < 3; i += 1) {
      const cells = (await rows.nth(i).locator("td").allInnerTexts()).map((t) => Number(t.replace("%", "")));
      expect(Math.abs(cells.reduce((a, b) => a + b, 0) - 100)).toBeLessThan(0.3);
    }
    await page.getByRole("radio", { name: /RANDOM/ }).check();
    await expect(page.getByTestId("no-regime-notice")).toBeVisible();
    await expectAccessible(page);
  });
});

test.describe("F3 異常事件研究", () => {
  test("pooled study is honest about significance and each event can be inspected", async ({ page }) => {
    await openRoute(page, "/events");
    await expect(page.getByTestId("negative-verdict")).toContainText("顯著的反彈");
    await expect(page.getByTestId("positive-verdict")).toContainText("涵蓋 0");
    await expect(page.getByTestId("control-events")).toHaveText("0");
    const links = page.getByTestId("events-table").locator("tbody a");
    expect(await links.count()).toBeGreaterThan(3);
    const second = await links.nth(1).innerText();
    await links.nth(1).click();
    await expect(page).toHaveURL(new RegExp(`date=${second}`));
    await expect(page.getByTestId("event-detail")).toContainText(second);
    await page.getByRole("radio", { name: /RANDOM/ }).check();
    await expect(page.getByText("這個標的沒有異常日")).toBeVisible();
  });
});

test.describe("F4 誠實回測", () => {
  test("heatmaps compare in- and out-of-sample results and report PBO and DSR", async ({ page }) => {
    await openRoute(page, "/backtest?symbol=0050");
    const pbo = Number((await page.getByTestId("pbo").innerText()).replace("%", ""));
    expect(pbo).toBeGreaterThanOrEqual(0);
    expect(pbo).toBeLessThanOrEqual(100);
    await expect(page.getByTestId("dsr")).toContainText("%");
    await expect(page.getByTestId("causal-check")).toContainText("通過");
    await expect(page.getByTestId("folds-table").locator("tbody tr")).not.toHaveCount(0);
    const cell = page.getByTestId("heat-oos").getByRole("button", { name: /短均線 5、長均線 20：/ });
    await cell.click();
    await expect(page).toHaveURL(/cell=0/);
    await expect(cell).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("radio", { name: "樣本內" }).check();
    await expect(page.getByTestId("heat-oos")).toBeHidden();
    await expect(page.getByTestId("heat-is").getByRole("button", { name: /短均線 5、長均線 20：/ })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("selected-cell")).toContainText("5／20");
    await page.getByRole("radio", { name: /RANDOM/ }).check();
    await expect(page.getByTestId("pbo")).toBeVisible();
    await expectAccessible(page);
  });
});

test.describe("F5 壓力測試", () => {
  test("simulation is reproducible, parameters live in the URL and a run can be cancelled", async ({ page }) => {
    await openRoute(page, "/stress?symbol=0050");
    const var95 = page.getByTestId("var95");
    await expect(var95).toBeVisible();
    const first = await var95.innerText();
    const cvar = Number((await page.getByTestId("cvar95").innerText()).replace("%", ""));
    expect(cvar).toBeGreaterThanOrEqual(Number(first.replace("%", "")));

    await page.reload();
    await expect(var95).toHaveText(first); // same seed, same answer

    await page.getByLabel("模擬天數").selectOption("20");
    await expect(page).toHaveURL(/horizon=20/);
    await page.getByRole("button", { name: "以新設定重新模擬" }).click();
    await expect(page.getByRole("button", { name: "已是最新結果" })).toBeVisible();
    expect(await var95.innerText()).not.toBe(first);

    await page.getByLabel("模擬天數").selectOption("250");
    await page.getByLabel("路徑數").selectOption("20000");
    await page.getByRole("button", { name: "以新設定重新模擬" }).click();
    const cancel = page.getByRole("button", { name: "取消" });
    await expect(cancel).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "模擬進度" })).toBeVisible();
    await cancel.click();
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "以新設定重新模擬" })).toBeVisible();
  });
});

test.describe("F6 研究快照", () => {
  test("a downloaded snapshot re-imports with the same fingerprint and a tampered one is rejected", async ({ page }) => {
    await openRoute(page, "/snapshot");
    await page.getByLabel("標的").selectOption("0050");
    await page.getByLabel(/快照名稱/).fill("E2E 測試");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "建立並下載快照" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^snapshot-E2E 測試-0050-[0-9a-f]{8}\.json$/);
    const path = (await file.path())!;
    const text = await readFile(path, "utf8");
    const snapshot = JSON.parse(text);
    await expect(page.getByTestId("created-snapshot")).toContainText(snapshot.fingerprint);

    await page.getByLabel("快照 A").setInputFiles(path);
    await expect(page.getByTestId("snapshot-a-status")).toContainText("指紋驗證通過");

    // An ASCII-only temp path: Chromium cannot read uploads from some non-ASCII paths.
    const tamperedPath = join(await mkdtemp(join(tmpdir(), "snapshot-")), "tampered.json");
    await writeFile(tamperedPath, JSON.stringify({ ...snapshot, results: { ...snapshot.results, pbo: 0.01 } }));
    await page.getByLabel("快照 B").setInputFiles(tamperedPath);
    await expect(page.getByTestId("snapshot-b-status")).toContainText("指紋不符");

    await page.getByLabel("快照 B").setInputFiles(path);
    await expect(page.getByTestId("diff-table")).toBeVisible();
    await expect(page.getByTestId("diff-table")).not.toContainText("不同");
    const reportDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "下載比較報告" }).click();
    const report = await readFile((await (await reportDownload).path())!, "utf8");
    expect(report).toContain("共 0 項不同");
    expect(report).toContain(snapshot.fingerprint);
    await expectAccessible(page);
  });
});

test.describe("F8 全市場盤後", () => {
  test("search, sort and type filters live in the URL and survive a reload", async ({ page }) => {
    await openRoute(page, "/market");
    await expect(page.getByTestId("market-sample")).toBeVisible();
    await expect(page.getByTestId("turnover-table").locator("tbody tr")).toHaveCount(5);
    const rows = page.getByTestId("market-table").locator("tbody tr");
    const total = await rows.count();
    expect(total).toBeGreaterThan(10);
    await page.getByRole("radio", { name: "ETF" }).check();
    await expect(page).toHaveURL(/kind=etf/);
    await expect(rows.first()).toContainText("ETF");
    expect(await rows.count()).toBeLessThan(total);
    await page.getByRole("radio", { name: "全部" }).check();
    await page.getByLabel("排序").selectOption("change_pct");
    await page.getByRole("radio", { name: "由大到小" }).check();
    // A colour crossfade temporarily makes the active label unreadable.
    const direction = page.getByRole("radio", { name: "由大到小" });
    const fadesText = await direction.evaluate(input => {
      const style = getComputedStyle(input.nextElementSibling!);
      return style.transitionDuration !== "0s" && style.transitionProperty.split(", ").some(
        property => ["all", "color", "background", "background-color"].includes(property),
      );
    });
    expect(fadesText).toBe(false);
    await expect(page).toHaveURL(/sort=change_pct/);
    await expect(page).toHaveURL(/desc=1/);
    const first = Number((await rows.nth(0).locator("td").nth(2).innerText()).replace(/[+%]/g, ""));
    const second = Number((await rows.nth(1).locator("td").nth(2).innerText()).replace(/[+%]/g, ""));
    expect(first).toBeGreaterThanOrEqual(second);
    await page.getByLabel("搜尋代號或名稱").fill("樣本股 02");
    await expect(rows).toHaveCount(1);
    await expect(page).toHaveURL(/q=/);
    await page.reload();
    await expect(page.getByLabel("搜尋代號或名稱")).toHaveValue("樣本股 02");
    const disclosure = page.getByText("資料來源與欄位說明", { exact: true });
    await expect(disclosure).toBeVisible();
    expect(await disclosure.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(24);
    await expect(rows).toHaveCount(1);
    await expectAccessible(page);
    // The nav link clears the search even though the page stays mounted.
    await (await openNavigation(page)).getByRole("link", { name: "全市場" }).click();
    await expect(page.getByLabel("搜尋代號或名稱")).toHaveValue("");
    await expect(page).not.toHaveURL(/q=/);
    expect(await rows.count()).toBeGreaterThan(1);
  });

  test("conditions narrow the table, combine, live in the URL and can be cleared", async ({ page }) => {
    const market = await fetchJson<TwseMarket>(page, "twse_market.json");
    const expected = (keep: (row: MarketRow) => boolean) => market.rows.filter(keep).length;
    await openRoute(page, "/market");
    const filters = page.getByRole("group", { name: "數值條件" });
    const status = page.getByRole("region", { name: "篩選報價" }).getByRole("status");
    const rows = page.getByTestId("market-table").locator("tbody tr");
    await filters.getByRole("button", { name: "本益比 15 倍以下" }).click();
    await expect(page).toHaveURL(/pe=\.\.15/);
    await expect(status).toContainText(`${expected((r) => r[6] !== null && Number(r[6].toFixed(2)) <= 15)} 檔`);
    const missing = expected((r) => r[6] === null);
    if (missing) await expect(status).toContainText(`另有 ${missing} 檔沒有公布所選數值`);

    await filters.getByText("自訂範圍", { exact: true }).click();
    await filters.getByLabel("殖利率下限").fill("2.5");
    await expect(page).toHaveURL(/yield=2\.5\.\./);
    const both = expected((r) => r[6] !== null && Number(r[6].toFixed(2)) <= 15 && r[7] !== null && r[7] >= 2.5);
    await expect(status).toContainText(`${both} 檔`);
    await expect(filters.getByRole("button", { name: "殖利率 2.5% 以上" })).toHaveAttribute("aria-pressed", "true");
    // A bound that cannot be used is explained and leaves the last usable one in place.
    await filters.getByLabel("殖利率上限").fill("1");
    await expect(filters.getByRole("alert")).toHaveText("下限不能大於上限");
    await expect(page).toHaveURL(/yield=2\.5\.\.(&|$)/);
    await expectAccessible(page);

    await page.reload();
    await expect(status).toContainText(`${both} 檔`);
    await page.getByRole("button", { name: "清除篩選" }).click();
    await expect(page).not.toHaveURL(/pe=|yield=/);
    await expect(rows).toHaveCount(Math.min(market.rows.length, 100));
  });

  test("conditions nothing meets explain how to get back", async ({ page }) => {
    await openRoute(page, "/market?pe=0..0.01");
    await expect(page.getByText("放寬或移除一個條件再試試。")).toBeVisible();
    await page.getByRole("button", { name: "清除搜尋與條件" }).click();
    await expect(page.getByTestId("market-table").locator("tbody tr").first()).toBeVisible();
  });
});

test.describe("F7 資料可信度", () => {
  test("every file passes in-browser SHA-256 verification against the manifest", async ({ page }) => {
    await openRoute(page, "/data");
    await expect(page.getByTestId("integrity-summary")).toHaveText("10/10");
    const manifest = await fetchJson<{ files: Record<string, string> }>(page, "manifest.json");
    const rows = page.getByTestId("integrity-table").locator("tbody tr");
    for (const [name, hash] of Object.entries(manifest.files)) {
      await expect(rows.filter({ hasText: name })).toContainText(hash);
      await expect(rows.filter({ hasText: name })).toContainText("相符");
    }
    const overview = await fetchJson<Overview>(page, "overview.json");
    expect(overview.symbols).toHaveLength(4);
    await expect(page.getByTestId("data-source")).toHaveText("合成資料");
  });
});

test("old stress results keep their own symbol, horizon, paths and baseline", async ({ page }) => {
  // Isolate the result/label contract from the maximum-size numerical benchmark.
  // Existing F5 and Python/TS parity tests still exercise the real worker.
  await page.addInitScript(() => {
    class DelayedWorker extends EventTarget {
      postMessage(request: { id: number; params: { horizon: number; paths: number } }) {
        const { id, params } = request;
        setTimeout(() => {
          const fan = Object.fromEntries(["0.05", "0.25", "0.5", "0.75", "0.95"].map(
            (q) => [q, Array.from({ length: params.horizon }, (_, i) => Number(q) * (i + 1) / 100)],
          ));
          this.dispatchEvent(new MessageEvent("message", { data: {
            id, type: "done", summary: {
              fan, terminal: Array.from({ length: params.paths }, (_, i) => i / params.paths / 10),
              var95: 0.1, cvar95: 0.12, var99: 0.15, cvar99: 0.17,
            },
          } }));
        }, 200);
      }
      terminate() { /* deliberately retain already queued messages */ }
    }
    Object.defineProperty(window, "Worker", { value: DelayedWorker });
  });
  await openRoute(page, "/stress?symbol=0050&horizon=20&paths=500");
  await expect(page.getByRole("button", { name: "已是最新結果" })).toBeVisible();
  const originalRisk = await page.getByTestId("risk-kpis").innerText();
  const originalResult = await page.getByTestId("stress-charts").innerText();
  await page.getByRole("radio", { name: /2330/ }).check();
  await page.getByLabel("模擬天數").selectOption("250");
  await page.getByLabel("路徑數").selectOption("20000");
  await page.getByRole("slider", { name: /區塊長度/ }).press("ArrowRight");
  await expect(page.getByText("設定已變更，下方仍是舊設定的結果。")).toBeVisible();
  await expect(page.getByTestId("risk-kpis")).toHaveText(originalRisk, { useInnerText: true });
  await expect(page.getByTestId("stress-charts")).toHaveText(originalResult, { useInnerText: true });
  await page.getByRole("button", { name: "以新設定重新模擬" }).click();
  await expect(page.getByRole("button", { name: "已是最新結果" })).toBeVisible();
  await expect(page.getByRole("figure", { name: "2330 未來 250 個交易日的報酬扇形圖" })).toBeVisible();
  await expect(page.getByTestId("fan-table").locator("tbody tr").last()).toContainText("250");
  await expect(page.getByRole("img", { name: /^期末報酬分布：20,000 條路徑/ })).toBeVisible();
});
