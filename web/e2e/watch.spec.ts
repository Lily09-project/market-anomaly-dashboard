import type { Overview } from "../src/lib/types";
import { expect, expectAccessible, fetchJson, openRoute, test } from "./fixtures";

const saved = (page: import("@playwright/test").Page) => page.evaluate(() => JSON.parse(localStorage.getItem("market:watch") ?? "[]") as string[]);

test("symbols added on an analysis page can be compared, removed and restored on one page", async ({ page }) => {
  await openRoute(page, "/watch");
  await expect(page.getByTestId("page-answer")).toContainText("加入常看的標的");
  await expect(page.getByTestId("watch-table")).toHaveCount(0);
  await expectAccessible(page);

  await openRoute(page, "/risk?symbol=2330");
  const bar = page.getByTestId("symbol-bar");
  await bar.getByRole("button", { name: /^加入自選/ }).click();
  await expect(bar.getByRole("button", { name: /^移出自選/ })).toBeVisible();
  await bar.getByRole("link", { name: "看自選" }).click();
  await expect(page.locator("h1")).toHaveText("我的自選");

  const table = page.getByTestId("watch-table");
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(1);
  for (const code of ["0050", "2317"]) {
    await page.getByRole("combobox", { name: "加入標的" }).fill(code);
    await page.getByRole("option", { name: new RegExp(code) }).first().click();
  }
  await expect(rows).toHaveCount(3);
  await expect(page.getByTestId("watch-headline")).toContainText("3 檔自選");
  await expectAccessible(page);

  // The headline counts agree with the table.
  const signs = await table.locator("tbody tr td:nth-child(3)").evaluateAll((cells) => cells.map((c) => c.getAttribute("data-sign")));
  const up = signs.filter((s) => s === "1").length;
  if (up) await expect(page.getByTestId("watch-headline")).toContainText(`${up} 檔上漲`);

  await table.getByRole("button", { name: "20 日波動" }).click();
  const volatility = await table.locator("tbody tr td:nth-child(5)").allInnerTexts();
  const numbers = volatility.map((v) => Number.parseFloat(v));
  expect(numbers).toEqual([...numbers].sort((a, b) => b - a));
  const order = await rows.locator("th a").allInnerTexts();
  await expect(page.getByRole("link", { name: "比較表中前 3 檔" })).toHaveAttribute("href", new RegExp(`symbol=${order[0]!.slice(0, 4)}`));

  await table.getByRole("button", { name: /^移出 ?2330/ }).click();
  await expect(rows).toHaveCount(2);
  const undo = page.getByRole("button", { name: "復原" });
  await expect(undo).toBeFocused();
  await undo.click();
  await expect(rows).toHaveCount(3);
  expect(await saved(page)).toEqual(["2330", "0050", "2317"]);

  await page.reload();
  await expect(rows).toHaveCount(3);

  // The same figure on the risk page.
  const shown = await rows.filter({ hasText: "2330" }).locator("td:nth-child(5)").innerText();
  await openRoute(page, "/risk?symbol=2330&window=20");
  await expect(page.locator(".kpi").first()).toContainText(shown);
});

test("a first visit can start from the common symbols instead of an empty page", async ({ page }) => {
  await openRoute(page, "/watch");
  const common = page.getByRole("group", { name: "常看的標的" });
  await expect(common).toBeVisible();
  const names = await common.getByRole("button", { name: /^＋/ }).allInnerTexts();
  expect(names.length).toBeGreaterThan(1);
  await common.getByRole("button", { name: `這 ${names.length} 檔都加入` }).click();
  await expect(page.getByTestId("watch-table").locator("tbody tr")).toHaveCount(names.length);
  await expect(common).toHaveCount(0);
  expect(await saved(page)).toHaveLength(names.length);
  // The other list is one tap away and starts empty.
  await page.getByRole("navigation", { name: "我的清單" }).getByRole("link", { name: "持股" }).click();
  await expect(page.locator("h1")).toHaveText("我的持股");
});

test("the compare page edits the same watchlist", async ({ page }) => {
  await openRoute(page, "/compare");
  await page.evaluate(() => localStorage.setItem("market:watch", JSON.stringify(["2330", "0050", "2317"])));
  await page.reload();
  const shelf = page.getByTestId("shortlist");
  await shelf.locator("summary").click();
  await expect(shelf.locator("summary")).toContainText("3 / 20");
  await expect(shelf.locator("li")).toHaveCount(3);
  await shelf.getByRole("button", { name: /^移除 0050/ }).click();
  expect(await saved(page)).toEqual(["2330", "2317"]);
});

test("the random control series cannot join the watchlist", async ({ page }) => {
  await openRoute(page, "/risk?symbol=RANDOM");
  const { symbols } = await fetchJson<Overview>(page, "overview.json");
  test.skip(!symbols.some((s) => s.is_control), "only the synthetic data has a control series");
  await expect(page.getByTestId("symbol-bar")).toContainText("RANDOM");
  await expect(page.getByRole("button", { name: /^加入自選/ })).toHaveCount(0);
});
