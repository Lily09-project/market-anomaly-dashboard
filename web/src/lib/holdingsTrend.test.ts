import { describe, expect, it } from "vitest";
import { holdingsTrend, trendStart } from "./holdingsTrend";
import type { Overview } from "./types";

const dates = ["2026-01-02", "2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08"];
const stock = (symbol: string, close: number[], is_control = false) => ({ symbol, name: symbol, is_control, close }) as unknown as Overview["symbols"][number];
const overview = { dates, symbols: [stock("2330", [100, 120, 90, 110, 130]), stock("0050", [10, 10, 10, 10, 20]), stock("SHORT", [1, 2]), stock("RANDOM", [1, 1, 1, 1, 1], true)] };
const held = [{ symbol: "2330", shares: 10, cost: 50 }, { symbol: "0050", shares: 100, cost: 8 }];

describe("holdingsTrend", () => {
  it("values today's shares at every close", () => {
    const trend = holdingsTrend(held, overview, "all")!;
    expect(trend.value).toEqual([2000, 2200, 1900, 2100, 3300]);
    expect(trend).toMatchObject({ dates, paid: 1300, high: { date: "2026-01-08", value: 3300 }, low: { date: "2026-01-06", value: 1900 }, covered: ["2330", "0050"], left: [] });
    expect(trend.change).toBeCloseTo(0.65);
    expect(trend.drop).toMatchObject({ from: "2026-01-05", to: "2026-01-06" });
    expect(trend.drop!.rate).toBeCloseTo(1900 / 2200 - 1);
  });
  it("annualises sample volatility and waits for twenty returns", () => {
    const days = Array.from({ length: 21 }, (_, i) => "2026-01-" + String(i + 1).padStart(2, "0"));
    const prices = [100];
    for (let i = 0; i < 20; i += 1) prices.push(prices[i]! * (i % 2 ? 0.99 : 1.01));
    const snapshot = { dates: days, symbols: [stock("2330", prices)] };
    expect(holdingsTrend(held, snapshot, "all")!.volatility).toBeCloseTo(Math.sqrt((20 * 0.01 ** 2 / 19) * 252));
    expect(holdingsTrend(held, { dates: days.slice(1), symbols: [stock("2330", prices.slice(1))] }, "all")!.volatility).toBeNull();
  });
  it("names the holdings without a history and leaves their cost out", () => {
    const trend = holdingsTrend([...held, { symbol: "6108", shares: 1000, cost: 40 }, { symbol: "SHORT", shares: 1, cost: 1 }, { symbol: "RANDOM", shares: 1, cost: 1 }], overview, "all")!;
    expect(trend.left).toEqual(["6108", "SHORT", "RANDOM"]);
    expect(trend.paid).toBe(1300);
  });
  it("has no fall to report when the value only rose", () => expect(holdingsTrend([held[1]!], overview, "all")!.drop).toBeNull());
  it("is empty when nothing held has a usable history", () => {
    expect(holdingsTrend([{ symbol: "6108", shares: 1, cost: 1 }], overview, "1y")).toBeNull();
    expect(holdingsTrend(held, { dates: ["2026-01-02"], symbols: [stock("2330", [100])] }, "1y")).toBeNull();
    expect(holdingsTrend(held.slice(0, 1), { dates, symbols: [stock("2330", [1, 2, NaN, 3, 4])] }, "all")).toBeNull();
  });
  it("starts at the close of the same day some months earlier, or the one before it", () => {
    const days = ["2025-05-29", "2025-05-30", "2025-06-02", "2026-02-26", "2026-03-02", "2026-05-29", "2026-05-31"];
    expect(days[trendStart(days, "1y")]).toBe("2025-05-30");
    expect(days[trendStart(days, "3m")]).toBe("2026-02-26");
    expect(trendStart(days, "all")).toBe(0);
    expect(trendStart(["2026-05-29", "2026-05-31"], "1y")).toBe(0);
    expect(trendStart([], "1y")).toBe(0);
    expect(holdingsTrend(held, { dates: days, symbols: [stock("2330", days.map((_, i) => i + 1))] }, "3m")!.dates).toEqual(days.slice(3));
  });
});
