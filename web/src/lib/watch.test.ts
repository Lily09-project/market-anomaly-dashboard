import { describe, expect, it } from "vitest";
import { rollingRelative, simpleReturns } from "./rollingRisk";
import type { Overview, Regimes } from "./types";
import { sortWatch, watchHeadline, watchRows } from "./watch";

const symbol = (id: string, close: number[]) => ({ symbol: id, name: `名稱${id}`, is_control: false, close, total_return: 0, vol_annual: 0, sharpe: 0, max_drawdown: 0, var95_daily: 0, cvar95_daily: 0 });
const flat = (n: number, value = 100) => new Array<number>(n).fill(value);
const overview: Overview = {
  dates: [],
  symbols: [symbol("A", [...flat(29), 110]), symbol("B", [200, ...flat(28), 90]), symbol("C", [100, 100.001]), symbol("D", [50]), { ...symbol("RANDOM", flat(30)), is_control: true }],
};
const regime = (state: number) => ({ current: { state, probability: 0.9, days: 4 }, vol_annual: [0.1, 0.4] });
const regimes = { symbols: { A: regime(1), B: regime(0) } } as unknown as Pick<Regimes, "symbols">;

describe("watchlist rows", () => {
  const rows = watchRows(overview, regimes, ["B", "GONE", "A", "RANDOM", "C", "D"]);

  it("keeps the saved order and leaves out symbols the data no longer covers", () => {
    expect(rows.map((r) => r.symbol)).toEqual(["B", "A", "C", "D"]);
  });

  it("computes changes, distance from the high and the state from the data", () => {
    const [b, a, , d] = rows;
    expect(a!.day).toBeCloseTo(0.1, 12);
    expect(a!.month).toBeCloseTo(0.1, 12);
    expect(a!.drawdown).toBe(0);
    expect([a!.tense, a!.stateDays, b!.tense]).toEqual([true, 4, false]);
    expect(b!.drawdown).toBeCloseTo(-0.55, 12);
    // One return of 10% among 20: sample standard deviation × √252.
    const r = 0.1;
    expect(a!.volatility).toBeCloseTo(Math.sqrt(((r * r - (r * r) / 20) / 19) * 252), 10);
    // Too little history is missing, never zero.
    expect([d!.day, d!.month, d!.volatility, d!.state]).toEqual([null, null, null, null]);
  });

  it("gives the same 20-day volatility as the risk page", () => {
    const close = Array.from({ length: 80 }, (_, i) => 100 + 9 * Math.sin(i * 1.7) + i / 3);
    const [row] = watchRows({ dates: [], symbols: [symbol("R", close)] }, regimes, ["R"]);
    const returns = simpleReturns(close);
    expect(row!.volatility).toBeCloseTo(rollingRelative(returns, returns, 20).at(-1)!.volatility!, 12);
  });

  it("sorts the largest first, the deepest fall first, and missing figures last", () => {
    expect(sortWatch(rows, "day").map((r) => r.symbol)).toEqual(["A", "C", "B", "D"]);
    expect(sortWatch(rows, "drawdown").map((r) => r.symbol)[0]).toBe("B");
    expect(sortWatch(rows, "volatility").slice(-2).map((r) => r.symbol)).toEqual(["C", "D"]);
    expect(sortWatch(rows, "added")).toEqual(rows);
  });

  it("counts only changes that show as non-zero", () => {
    expect(watchHeadline(rows)).toBe("4 檔自選，1 檔上漲、1 檔下跌");
    expect(watchHeadline(rows.filter((r) => r.symbol === "C"))).toBe("1 檔自選，價格都沒有變動");
    expect(watchHeadline(rows.filter((r) => r.symbol === "A"))).toBe("1 檔自選，1 檔上漲");
  });
});
