import { describe, expect, it } from "vitest";
import { latestEvent, marketStanding, shareBelow, splitText, standingText, stockHeadline } from "./stock";
import type { MarketEvent, MarketRow } from "./types";

const row = (code: string, value: number | null, pe: number | null, dividend: number | null, pb: number | null): MarketRow => [code, code, 10, 0, 0, value, pe, dividend, pb, null, null];

describe("stockHeadline", () => {
  it("states the move and the distance from the period's high", () => {
    expect(stockHeadline([100, 150, 120], "1y")).toBe("近 1 年上漲 20.0%，比期間高點低 20.0%");
    expect(stockHeadline([100, 90, 80], "3y")).toBe("近 3 年下跌 20.0%，比期間高點低 20.0%");
  });
  it("says so when the latest close is the high, or nothing moved", () => {
    expect(stockHeadline([100, 90, 130], "all")).toBe("整段期間上漲 30.0%，收在這段期間的最高點");
    expect(stockHeadline([100, 100.01], "1y")).toBe("近 1 年價格持平，收在這段期間的最高點");
  });
  it("does not invent a move from a single close", () => {
    expect(stockHeadline([100], "1y")).toContain("資料不足");
  });
});

describe("shareBelow", () => {
  it("compares with the other values only, so the lowest is 0 and the highest is 1", () => {
    expect(shareBelow([1, 2, 3, 4, 5], 1)).toBe(0);
    expect(shareBelow([1, 2, 3, 4, 5], 5)).toBe(1);
    expect(shareBelow([1, 2, 2, 4, 5], 2)).toBe(0.25);
    expect(shareBelow([7], 7)).toBeNull();
  });
});

describe("standingText", () => {
  it("keeps the ends for stocks that are really at the end", () => {
    expect([1, 0.9995, 0.704, 0.0004, 0].map(standingText)).toEqual(["所有股票中最高", "高於 99% 的股票", "高於 70% 的股票", "高於 1% 的股票", "沒有更低的股票"]);
  });
});

describe("marketStanding", () => {
  const rows = [row("0050", 900, null, null, null), row("1101", 1, 10, 5, 1), row("2330", 100, 30, 1, 8), row("2317", 50, 20, null, 2), row("9999", null, null, 3, 4)];
  it("ranks a stock among the listed stocks that publish the figure", () => {
    const standing = Object.fromEntries(marketStanding(rows, "2330")!.map((s) => [s.key, s]));
    expect(standing.pe).toMatchObject({ value: 30, median: 20, below: 1, count: 3 });
    expect(standing.yield).toMatchObject({ value: 1, median: 3, below: 0, count: 3 });
    expect(standing.pb).toMatchObject({ median: 3, count: 4 });
    // The ETF trades more than any stock, but it is not in the comparison.
    expect(standing.value).toMatchObject({ below: 1, count: 3 });
  });
  it("keeps a missing figure missing", () => {
    expect(marketStanding(rows, "2317")!.find((s) => s.key === "yield")).toMatchObject({ value: null, below: null });
  });
  it("offers nothing for ETFs and unlisted codes", () => {
    expect(marketStanding(rows, "0050")).toBeNull();
    expect(marketStanding(rows, "RANDOM")).toBeNull();
  });
});

describe("splitText", () => {
  it("words a split and a capital reduction differently", () => {
    expect(splitText({ effective_date: "2025-06-18", new_units_per_old: 4 })).toContain("1 股分割成 4 股");
    expect(splitText({ effective_date: "2026-12-14", new_units_per_old: 0.7276355244 })).toContain("1 股換成 0.7276 股");
  });
});

describe("latestEvent", () => {
  const event = (date: string) => ({ date, return: -0.07, z: -6, state: 0, injected: null, car_post: null }) satisfies MarketEvent;
  it("finds the most recent date in any order", () => {
    expect(latestEvent([event("2025-04-07"), event("2026-10-08"), event("2022-01-03")])?.date).toBe("2026-10-08");
    expect(latestEvent([])).toBeNull();
  });
});
