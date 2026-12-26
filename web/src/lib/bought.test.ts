import { describe, expect, it } from "vitest";
import { boughtHeadline, exactMoney, formatMoney, holdingSpread, runBought, yearsBack } from "./bought";

const DATES = ["2024-01-30", "2024-01-31", "2024-02-01", "2024-02-02", "2024-03-04"];

describe("runBought", () => {
  it("buys once at the first close on or after the chosen day", () => {
    // 2024-01-28 is a Sunday: the first close after it is 01-30, at 100.
    const r = runBought(DATES, [100, 80, 90, 120, 150], "2024-01-28", 1000, "once")!;
    expect(r.dates[0]).toBe("2024-01-30");
    expect(r.value).toEqual([1000, 800, 900, 1200, 1500]);
    expect(r.invested).toEqual([1000, 1000, 1000, 1000, 1000]);
    expect(r.buys).toBe(1);
    expect(r.gain).toBeCloseTo(0.5, 12);
    expect(r.worst!.date).toBe("2024-01-31");
    expect(r.worst!.gain).toBeCloseTo(-0.2, 12);
    // Two of the four closes after the purchase were below the money put in.
    expect(r.underwater).toBe(0.5);
  });

  it("buys again at the first close of every later month, not on a fixed day", () => {
    const r = runBought(DATES, [100, 80, 50, 100, 200], "2024-01-01", 1000, "monthly")!;
    // 10 shares at 100, 20 at 50, 5 at 200.
    expect(r.buys).toBe(3);
    expect(r.invested).toEqual([1000, 1000, 2000, 2000, 3000]);
    expect(r.value).toEqual([1000, 800, 1500, 3000, 7000]);
    expect(r.gain).toBeCloseTo(7000 / 3000 - 1, 12);
    expect(r.worst!.date).toBe("2024-02-01");
  });

  it("reports no worst day when the holding never fell below the money put in", () => {
    const r = runBought(DATES, [0.1, 0.1, 0.3, 0.7, 0.7], "2024-01-30", 1000, "once")!;
    expect(r.worst).toBeNull();
    expect(r.underwater).toBe(0);
  });

  it("refuses dates without a later close and unusable input", () => {
    const close = [1, 2, 3, 4, 5];
    expect(runBought(DATES, close, "2024-03-04", 1000, "once")).toBeNull();
    expect(runBought(DATES, close, "2025-01-01", 1000, "once")).toBeNull();
    expect(runBought(DATES, close, "2024-01-30", 0, "once")).toBeNull();
    expect(runBought(DATES, [1, 0, 3, 4, 5], "2024-01-30", 1000, "once")).toBeNull();
    expect(runBought(DATES, [1, 2], "2024-01-30", 1000, "once")).toBeNull();
  });
});

describe("yearsBack", () => {
  it("goes back by the calendar and lands on a trading day", () => {
    const dates = ["2021-02-26", "2021-03-02", "2023-02-28", "2024-02-29"];
    expect(yearsBack(dates, 1)).toBe("2024-02-29");
    expect(yearsBack(dates, 3)).toBe("2021-03-02");
    expect(yearsBack(dates, 9)).toBe("2021-02-26");
  });
});

describe("holdingSpread", () => {
  it("covers every start that has a full holding period", () => {
    // Two-day holds: 100→120, 80→40, 120→132.
    const r = holdingSpread([100, 80, 120, 40, 132], 2)!;
    expect(r.starts).toBe(3);
    expect(r.won).toBeCloseTo(2 / 3, 12);
    expect(r.low).toBeCloseTo(-0.5, 12);
    expect(r.median).toBeCloseTo(0.1, 12);
    expect(r.high).toBeCloseTo(0.2, 12);
  });

  it("averages the middle two of an even count and needs one full period", () => {
    expect(holdingSpread([100, 110, 99], 1)!.median).toBeCloseTo(0, 12);
    expect(holdingSpread([100, 110], 2)).toBeNull();
    expect(holdingSpread([100, 110], 0)).toBeNull();
  });
});

describe("wording", () => {
  it("uses 萬 from ten thousand and keeps the exact amount available", () => {
    expect([999.6, 9_999.4, 9_999.6, 100_000, 212_345, 12_345_678].map(formatMoney)).toEqual(["1,000 元", "9,999 元", "1 萬元", "10 萬元", "21.2 萬元", "1,234.6 萬元"]);
    expect(exactMoney(212_345.4)).toBe("212,345 元");
  });

  it("says gain, loss or neither without a contradicting sign", () => {
    const at = (last: number) => boughtHeadline(runBought(DATES, [100, 100, 100, 100, last], "2024-01-30", 100_000, "once")!);
    expect(at(212)).toBe("10 萬元變成 21.2 萬元，賺 112.0%");
    expect(at(90)).toBe("10 萬元變成 9 萬元，賠 10.0%");
    expect(at(99.99)).toBe("10 萬元變成 10 萬元，幾乎沒賺沒賠");
  });
});
