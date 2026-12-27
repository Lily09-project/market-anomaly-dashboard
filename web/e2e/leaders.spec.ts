import type { TwseMarket } from "../src/lib/types";
import { expect, expectAccessible, fetchJson, openRoute, test } from "./fixtures";

test("the home page ranks the day the way the exchange file does, and each stock opens", async ({ page }) => {
  await openRoute(page, "/");
  const { rows } = await fetchJson<TwseMarket>(page, "twse_market.json");
  const quoted = rows.flatMap((r) => (r[2] === null || r[4] === null ? [] : [{ code: r[0], change: r[4], value: r[5] ?? 0 }]));
  const leaders = page.getByTestId("leaders");
  const phone = page.viewportSize()!.width <= 900;
  // Compared by value, not by code: several stocks can stop at the same daily limit.
  const best = (pick: (r: (typeof quoted)[number]) => number) => quoted.map(pick).sort((a, b) => b - a).slice(0, 5);
  const expected = { 漲最多: best((r) => r.change).filter((v) => v > 0), 跌最多: best((r) => -r.change).filter((v) => v > 0), 成交最多: best((r) => r.value) };
  for (const [title, values] of Object.entries(expected)) {
    if (phone) {
      await leaders.getByRole("button", { name: title }).click();
      await expect(leaders.locator("ol:visible")).toHaveCount(1);
    }
    const list = leaders.locator("section", { hasText: `看${title}的完整排行` });
    await expect(list.getByRole("listitem")).toHaveCount(values.length);
    const codes = await list.getByRole("listitem").locator(".leaders-name").allTextContents();
    const found = codes.map((text) => quoted.find((r) => r.code === text.split(" ")[0])!);
    expect(found.map((r) => (title === "成交最多" ? r.value : Math.abs(r.change)))).toEqual(values);
  }
  await expectAccessible(page);

  const last = leaders.locator("section:visible").last();
  await last.getByRole("listitem").first().getByRole("link").click();
  await expect(page).toHaveURL(/#\/(stock\?symbol=|market\?q=)/);
  await openRoute(page, "/");
  // The selected tab can survive this back-and-forth navigation on a narrow layout.
  // Choose the intended rank explicitly before checking its full ranking link.
  if (phone) await leaders.getByRole("button", { name: "漲最多", exact: true }).click();
  await leaders.getByRole("link", { name: "看漲最多的完整排行", exact: true }).click();
  await expect(page).toHaveURL(/#\/market\?sort=change_pct&desc=1/);
});
