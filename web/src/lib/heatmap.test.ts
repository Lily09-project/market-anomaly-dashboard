import { describe, expect, it } from "vitest";
import { heatLayout, heatLevel, heatStocks, tileText, treemap } from "./heatmap";
import type { MarketRow } from "./types";

const row = (code: string, change: number | null, value: number | null): MarketRow => [code, `名${code}`, 10, 0, change, value, null, null, null, null, null] as unknown as MarketRow;

describe("treemap", () => {
  const values = [60, 25, 9, 4, 1, 1];
  it.each([[1136, 608], [358, 672], [300, 300]])("fills %i × %i without gaps, each area in proportion", (width, height) => {
    const tiles = treemap(values, width, height);
    tiles.forEach((t, i) => {
      expect(t.w * t.h).toBeCloseTo((values[i]! / 100) * width * height, 4);
      expect(t.x).toBeGreaterThanOrEqual(-1e-6);
      expect(t.y).toBeGreaterThanOrEqual(-1e-6);
      expect(t.x + t.w).toBeLessThanOrEqual(width + 1e-6);
      expect(t.y + t.h).toBeLessThanOrEqual(height + 1e-6);
    });
    for (const [i, a] of tiles.entries()) for (const b of tiles.slice(i + 1)) {
      expect(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-6).toBe(false);
    }
  });
  it("keeps equal values close to square", () => {
    for (const t of treemap(Array<number>(16).fill(1), 400, 400)) expect(Math.max(t.w / t.h, t.h / t.w)).toBeLessThan(1.5);
  });
  it("draws nothing without a size or a value", () => {
    expect(treemap([], 10, 10)).toEqual([]);
    expect(treemap([1], 0, 10)).toEqual([{ x: 0, y: 0, w: 0, h: 0 }]);
    expect(treemap([0], 10, 10)).toEqual([{ x: 0, y: 0, w: 0, h: 0 }]);
  });
});

describe("heatStocks", () => {
  const rows = [row("2330", 0.01, 50), row("0050", -0.02, 30), row("1101", null, 20), row("2002", 0, 0), row("2603", 0.1, null)];
  it("takes the largest turnover of the chosen kind, with its share of that kind", () => {
    const all = heatStocks(rows, undefined, 2);
    expect(all.stocks.map((s) => s.symbol)).toEqual(["2330", "0050"]);
    expect(all.share).toBeCloseTo(0.8);
    expect(heatStocks(rows, "etf", 5)).toMatchObject({ share: 1, stocks: [{ symbol: "0050" }] });
    expect(heatStocks(rows, "stock", 1).share).toBeCloseTo(50 / 70);
  });
  it("is empty on a day without trades", () => expect(heatStocks([row("2002", 0, 0)], undefined, 5)).toEqual({ stocks: [], total: 0, share: 0 }));
});

describe("heatLayout", () => {
  it("draws every stock that is large enough to press", () => {
    const even = Array.from({ length: 50 }, (_, i) => row(`${1000 + i}`, 0.01, 10));
    expect(heatLayout(even, undefined, 40, 358, 672).stocks).toHaveLength(40);
    const skewed = [row("2330", 0.01, 1000), ...Array.from({ length: 30 }, (_, i) => row(`${3000 + i}`, 0.01, 30 / (i + 1)))];
    const { stocks, tiles, total, share } = heatLayout(skewed, undefined, 40, 358, 672);
    expect(stocks.length).toBeLessThan(31);
    expect(tiles).toHaveLength(stocks.length);
    expect(Math.min(...tiles.flatMap((t) => [t.w, t.h]))).toBeGreaterThanOrEqual(26);
    expect(share).toBeCloseTo(stocks.reduce((sum, s) => sum + s.value, 0) / total);
    // One more would have been too small.
    expect(Math.min(...treemap(heatStocks(skewed, undefined, stocks.length + 1).stocks.map((s) => s.value), 358, 672).flatMap((t) => [t.w, t.h]))).toBeLessThan(26);
  });
  it("still shows a single stock, and an empty day", () => {
    expect(heatLayout([row("2330", 0, 5)], undefined, 40, 10, 10).tiles).toHaveLength(1);
    expect(heatLayout([], undefined, 40, 358, 672)).toMatchObject({ stocks: [], tiles: [] });
  });
});

it("puts a change into the band of the figure as shown", () => {
  expect([0.1, 0.05, 0.0499, 0.02, 0.0199, 0.00004, 0, -0.00004, -0.01, -0.02, -0.05].map(heatLevel)).toEqual([3, 3, 2, 2, 1, 0, 0, 0, -1, -2, -3]);
  expect(heatLevel(null)).toBeNull();
});

describe("tileText", () => {
  const stock = { symbol: "0050", name: "元大台灣50", change: 0.1 };
  it("shows the name and the change where both fit", () => expect(tileText({ symbol: "2330", name: "台積電", change: 0.0266 }, { w: 300, h: 200 })).toMatchObject({ name: "台積電", change: true }));
  it("falls back to the code, then to nothing", () => {
    expect(tileText(stock, { w: 44, h: 60 })).toMatchObject({ name: "0050", change: false });
    expect(tileText(stock, { w: 26, h: 60 })).toBeNull();
    expect(tileText(stock, { w: 300, h: 14 })).toBeNull();
  });
  it("needs more room when the reader enlarges text", () => {
    expect(tileText(stock, { w: 90, h: 40 }, 1)?.name).toBe("元大台灣50");
    expect(tileText(stock, { w: 90, h: 40 }, 2)).toBeNull();
  });
});
