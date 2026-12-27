import { render, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import html from "../index.html?raw";
import App from "./App";
import type { Loader } from "./lib/data";
import type { DataFiles, Provenance, Summary, SummarySymbol } from "./lib/types";
import { renderHome } from "./prerender";

const symbol = (code: string, change: number): SummarySymbol => ({
  symbol: code, name: `股票${code}`, is_control: false, close: 100, change, tense: change < 0, pbo: 0.6, oos_sharpe_stitched: 0.1, buy_hold_sharpe_oos: 0.5,
});
const files = {
  "summary.json": { date: "2026-12-24", market: { date: "2026-12-24", up: 620, down: 380, flat: 90, taiex: 23000, taiex_change: 0.004, leaders: { up: [["6108", "競國", 48.95, 0.1, 271520027]], down: [["5203", "訊連", 64.8, -0.0987, 330638728]], active: [["2330", "股票2330", 100, 0.012, 6.3e10]] } }, symbols: [symbol("2330", 0.012), symbol("0050", -0.004), symbol("2317", 0)] } as Summary,
  "provenance.json": { is_simulated: false, provider: "finmind", range: { start: "2019-01-02", end: "2026-12-24" }, trading_days: 1900 } as unknown as Provenance,
};
/** Generated ids, the order of attributes and the spacing inside style attributes differ between the two renderers. */
const settled = (element: Element) => {
  const html = element.outerHTML.replace(/_r_\w+_|_R_\w*_/g, "id").replace(/style="([^"]*?);?"/g, (_, css: string) => `style="${css.replace(/\s/g, "")}"`);
  return html.replace(/<(\w+)((?: [\w-]+="[^"]*")*)/g, (_, tag: string, attributes: string) => `<${tag} ${(attributes.match(/[\w-]+="[^"]*"/g) ?? []).sort().join(" ")}`);
};

it("the static home page is the page the app shows, word for word", async () => {
  window.location.hash = "";
  const loader = {
    load: (name: keyof DataFiles) => Promise.resolve((files as Partial<DataFiles>)[name]),
    peek: (name: keyof DataFiles) => (files as Partial<DataFiles>)[name],
    subscribe: () => () => undefined, hasDeploymentChanged: () => false,
  } as unknown as Loader;
  const live = render(<App loader={loader} />);
  await waitFor(() => expect(live.container.querySelector(".lookup-list a")).not.toBeNull());
  const still = document.createElement("div");
  still.innerHTML = renderHome(files);
  expect(still.querySelector("h1")!.textContent).toBe("臺股收盤重點");
  expect(still.querySelector(".cover-breadth")!.textContent).toContain("共 1,090 檔");
  for (const part of [".cover", ".leaders", ".cover-research", ".contents"]) expect(settled(still.querySelector(part)!)).toBe(settled(live.container.querySelector(part)!));
  for (const part of ["header.site-header", "main", "footer"]) expect(still.querySelector(part)!.textContent).toBe(live.container.querySelector(part)!.textContent);
});

it("index.html keeps a place for the home page beside the loading page", () => {
  expect(html).toMatch(/<div id="root">\s*<!--home-->[\s\S]*<!--\/home-->\s*<div class="boot-page">/);
});
