import { readFile } from "node:fs/promises";
import type { Overview, Summary, TwseMarket } from "../src/lib/types";
import { expect, expectAccessible, fetchJson, openNavigation, openRoute, test } from "./fixtures";

type Page = import("@playwright/test").Page;
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("market:holdings") ?? "[]") as string[]);
const exact = (value: number) => `${Math.round(value).toLocaleString("en-US")} 元`;

/** Closes as the page reads them: the exchange file first, then the site's own stocks. */
async function closes(page: Page) {
  const market = await fetchJson<TwseMarket>(page, "twse_market.json");
  const summary = await fetchJson<Summary>(page, "summary.json");
  return new Map([...summary.symbols.map((s) => [s.symbol, s.close] as const), ...market.rows.flatMap((r) => (r[2] === null ? [] : [[r[0], r[2]] as const]))]);
}

async function add(page: Page, symbol: string, shares: string, cost: string) {
  await page.getByRole("combobox", { name: "標的" }).fill(symbol);
  await page.getByRole("option", { name: new RegExp(`^${symbol}`) }).first().click();
  await expect(page.getByLabel("股數")).toBeFocused();
  await page.getByLabel("股數").fill(shares);
  await page.getByLabel("每股成本（元）").fill(cost);
  await page.getByRole("button", { name: "加入", exact: true }).click();
}

test("holdings are valued at the last close, merged, edited, removed and restored", async ({ page }) => {
  const price = await closes(page);
  await openRoute(page, "/holdings");
  await expect(page.getByTestId("page-answer")).toContainText("記下持股");
  await expectAccessible(page);

  await add(page, "2330", "1000", "50");
  await add(page, "0050", "300", "200.5");
  const rows = page.getByTestId("holding");
  await expect(rows).toHaveCount(2);
  const paid = 1000 * 50 + 300 * 200.5;
  const value = 1000 * price.get("2330")! + 300 * price.get("0050")!;
  const answer = page.getByTestId("page-answer");
  await expect(answer).toContainText(`投入 ${exact(paid)}`);
  await expect(page.getByTestId("holdings-headline")).toContainText(`${value > paid ? "賺" : "賠"} ${Math.abs((value / paid - 1) * 100).toFixed(1)}%`);
  await expectAccessible(page);

  // Buying more of the same stock joins it at the average cost.
  await add(page, "2330", "3000", "90");
  await expect(rows).toHaveCount(2);
  await expect(page.getByRole("status").filter({ hasText: "已合併" })).toContainText("4 張，平均成本 80.00");

  await page.getByRole("button", { name: /^修改 ?2330/ }).click();
  await expect(page.getByLabel("股數")).toHaveValue("4000");
  await page.getByLabel("股數").fill("2000");
  await page.getByRole("button", { name: "儲存修改" }).click();
  expect(await saved(page)).toEqual(["2330|2000|80", "0050|300|200.5"]);

  await page.getByRole("button", { name: /^移出 ?0050/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.getByRole("button", { name: "復原" })).toBeFocused();
  await page.getByRole("button", { name: "復原" }).click();
  await expect(rows).toHaveCount(2);
  await page.reload();
  await expect(rows).toHaveCount(2);
  // Nothing about the holdings is in the address.
  expect(page.url()).toMatch(/#\/holdings$/);
});

test("a wrong number is explained and nothing is saved", async ({ page }) => {
  await openRoute(page, "/holdings");
  const submit = page.getByRole("button", { name: "加入", exact: true });
  const alert = page.locator(".holding-error");
  await submit.click();
  await expect(alert).toContainText("先選一檔標的");
  await page.getByRole("button", { name: /^2330/ }).click();
  await page.getByLabel("股數").fill("1.5");
  await submit.click();
  await expect(alert).toContainText("整數");
  await page.getByLabel("股數").fill("10");
  await submit.click();
  await expect(alert).toContainText("每股成本");
  await expect(page.getByTestId("holding")).toHaveCount(0);
  expect(await saved(page)).toEqual([]);
});

test("damaged entries are ignored, and a stock without a price is named and left out of the total", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("market:holdings", JSON.stringify(["2330|10|50", "ZZZZ|5|10", "2317|abc|1", "<img>|1|1"])));
  await openRoute(page, "/holdings");
  await expect(page.getByTestId("holding")).toHaveCount(1);
  await expect(page.getByRole("region", { name: "沒有收盤價的持股" })).toContainText("ZZZZ，5 股");
  await expect(page.getByTestId("page-answer")).toContainText(`投入 ${exact(500)}`);
});

test("the page still works for the tracked stocks when the exchange file cannot be read", async ({ page, watch }) => {
  await page.route("**/data/twse_market.json*", (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem("market:holdings", JSON.stringify(["2330|10|50"])));
  await openRoute(page, "/holdings");
  await expect(page.getByTestId("holding")).toHaveCount(1);
  await expect(page.getByText("全市場報價目前讀不到")).toBeVisible();
  // Only the file blocked above may fail.
  expect(watch.errors.every((e) => e.includes("twse_market.json") || e.includes("net::ERR_FAILED"))).toBe(true);
  watch.errors.length = 0;
});

test("the menu, the home page and the watchlist all lead here", async ({ page }) => {
  await openRoute(page, "/");
  await page.getByRole("link", { name: "記下持股，看賺賠" }).click();
  await expect(page.locator("h1")).toHaveText("我的持股");
  await page.getByRole("navigation", { name: "我的清單" }).getByRole("link", { name: "自選" }).click();
  await expect(page.locator("h1")).toHaveText("我的自選");
  await (await openNavigation(page)).getByRole("link", { name: "我的持股" }).click();
  await expect(page.locator("h1")).toHaveText("我的持股");
});

test("the shared picture says percentages and never the money", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("market:holdings", JSON.stringify(["2330|1234|50", "0050|777|100"])));
  await page.addInitScript(() => {
    const written: string[] = [];
    Object.assign(window, { written });
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text: string, ...rest) { written.push(text); return original.call(this, text, ...(rest as [number, number])); };
  });
  await openRoute(page, "/holdings");
  await page.evaluate(() => Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true }));
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "存成圖片" }).click()]);
  expect(download.suggestedFilename()).toBe("holdings.png");
  const text = (await page.evaluate(() => (window as unknown as { written: string[] }).written)).join("");
  expect(text).toContain("2 檔持股");
  expect(text).toContain("%");
  expect(text).not.toMatch(/1,?234|777|萬元|\d 元/);
});

test("holdings can be kept as a file and brought back in an empty browser", async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("market:holdings", JSON.stringify(["2330|1234|50.5", "0050|777|100"])); } });
  await openRoute(page, "/holdings");
  const backup = page.getByRole("region", { name: "備份與還原" });
  const [download] = await Promise.all([page.waitForEvent("download"), backup.getByRole("button", { name: "下載備份檔" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^holdings-\d{4}-\d{2}-\d{2}\.json$/);
  const file = { name: download.suggestedFilename(), mimeType: "application/json", buffer: await readFile((await download.path())!) };
  await expect(backup.getByRole("status")).toContainText("共 2 檔");

  // A browser that has nothing takes the file as it is.
  await page.evaluate(() => localStorage.removeItem("market:holdings"));
  await page.reload();
  await expect(page.getByTestId("holding")).toHaveCount(0);
  await expect(backup.getByRole("button", { name: "下載備份檔" })).toHaveCount(0);
  await expectAccessible(page);
  await backup.getByLabel("從備份檔還原").setInputFiles(file);
  await expect(page.getByTestId("holding")).toHaveCount(2);
  expect(await saved(page)).toEqual(["2330|1234|50.5", "0050|777|100"]);

  // With holdings of its own it asks first, and the change can be taken back.
  await page.getByRole("button", { name: /^移出 ?0050/ }).click();
  await backup.getByLabel("從備份檔還原").setInputFiles(file);
  await expect(backup.getByRole("button", { name: "換成備份的 2 檔" })).toBeFocused();
  await expectAccessible(page);
  await backup.getByRole("button", { name: "不要換" }).click();
  expect(await saved(page)).toEqual(["2330|1234|50.5"]);
  await backup.getByLabel("從備份檔還原").setInputFiles(file);
  await backup.getByRole("button", { name: "換成備份的 2 檔" }).click();
  await expect(page.getByTestId("holding")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "復原" })).toBeFocused();
  await page.getByRole("button", { name: "復原" }).click();
  expect(await saved(page)).toEqual(["2330|1234|50.5"]);
});

test("a file that is not a backup changes nothing", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("market:holdings", JSON.stringify(["2330|10|50"])));
  await openRoute(page, "/holdings");
  const backup = page.getByRole("region", { name: "備份與還原" });
  for (const buffer of [Buffer.from("hello"), Buffer.from('{"kind":"other"}'), Buffer.alloc(80 * 1024, "x")]) {
    await backup.getByLabel("從備份檔還原").setInputFiles({ name: "a.json", mimeType: "application/json", buffer });
    await expect(backup.getByRole("alert")).toHaveText("這不是持股備份檔。原本的持股沒有變。");
  }
  expect(await saved(page)).toEqual(["2330|10|50"]);
});

test("the history values today's shares at past closes and names the stocks without one", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("market:holdings", JSON.stringify(["2330|1000|50", "0050|300|200"])));
  await openRoute(page, "/holdings");
  const { dates, symbols } = await fetchJson<Overview>(page, "overview.json");
  const close = (symbol: string) => symbols.find((s) => s.symbol === symbol)!.close;
  const worth = (i: number) => 1000 * close("2330")[i]! + 300 * close("0050")[i]!;
  const trend = page.getByTestId("holding-trend");
  const last = dates.length - 1;
  // The last close on or before the same day a year, or three months, earlier.
  const back = (months: number) => { const day = new Date(`${dates[last]}T00:00:00Z`), date = day.getUTCDate(); day.setUTCMonth(day.getUTCMonth() - months); if (day.getUTCDate() !== date) day.setUTCDate(0); const target = day.toISOString().slice(0, 10); return dates.findLastIndex((date) => date <= target); };
  await trend.getByText("以表格檢視資料").click();
  const table = trend.getByTestId("trend-table").getByRole("row");
  await expect(table.nth(1)).toContainText(dates[back(12)]!);
  await expect(table.nth(1)).toContainText(exact(worth(back(12))));
  await expect(table.last()).toContainText(exact(worth(last)));
  await trend.locator("label", { hasText: "近 3 個月" }).click();
  await expect(table.nth(1)).toContainText(exact(worth(back(3))));
  await expect(trend.getByTestId("trend-left")).toHaveCount(0);
  await expectAccessible(page);

  // The exchange lists more stocks than the site has a history for.
  const { rows } = await fetchJson<TwseMarket>(page, "twse_market.json");
  const other = rows.find((r) => r[2] !== null && !symbols.some((s) => s.symbol === r[0]))!;
  await page.addInitScript((code) => localStorage.setItem("market:holdings", JSON.stringify([`2330|1000|50`, `${code}|10|10`])), other[0]);
  await page.reload();
  await expect(trend.getByTestId("trend-left")).toContainText(other[0]);
});

test("named portfolios keep old positions separate and persist through reload", async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("market:holdings")) localStorage.setItem("market:holdings", JSON.stringify(["2330|100|80"]));
  });
  await openRoute(page, "/holdings");
  const rows = page.getByTestId("holding");
  const select = page.getByLabel("切換投資組合");
  await expect(rows).toHaveCount(1);
  await page.getByText("投資組合 · 原有持股").click();
  await page.getByLabel("組合名稱", { exact: true }).fill("長期持有");
  await page.getByRole("button", { name: "新增組合" }).click();
  await expect(rows).toHaveCount(0);
  await add(page, "0050", "25", "20");
  await expect(rows).toContainText("0050");
  await page.getByRole("button", { name: "重新命名" }).click();
  await page.getByLabel("新組合名稱").fill("退休");
  await page.getByRole("button", { name: "儲存組合名稱" }).click();
  await page.reload();
  await expect(rows).toContainText("2330");
  await page.getByText("投資組合 · 原有持股").click();
  await select.selectOption({ label: "退休" });
  await expect(rows).toContainText("0050");
  await expect(rows).toHaveCount(1);
  const privacy = page.getByRole("button", { name: "持股隱私模式" });
  await privacy.click();
  await expect(page.getByText("投資組合 · 退休")).toHaveCount(0);
  await expect(select).toHaveCount(0);
  await privacy.click();
  await expect(page.getByText("投資組合 · 退休")).toBeVisible();
  await expect(rows).toContainText("0050");
});

test("privacy mode hides stored position details until the reader reveals them", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("market:holdings", JSON.stringify(["2330|100|5432"])));
  await openRoute(page, "/holdings");
  const rows = page.getByTestId("holding");
  await expect(rows).toContainText("2330");
  const privacy = page.getByRole("button", { name: "持股隱私模式" });
  await privacy.focus();
  await privacy.press("Space");
  await expect(privacy).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(0);
  await expect(page.getByLabel("股數")).toHaveCount(0);
  await expect(page.getByTestId("holdings-headline")).toHaveCount(0);
  expect(await saved(page)).toEqual(["2330|100|5432"]);
  await privacy.press("Space");
  await expect(rows).toContainText("2330");
});
