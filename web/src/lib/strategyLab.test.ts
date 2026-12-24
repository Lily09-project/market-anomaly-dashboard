import { describe, expect, it } from "vitest";
import { mulberry32 } from "./rng";
import { runLab, type LabSettings } from "./strategyLab";

const day = (i: number) => new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);
const dates = Array.from({ length: 200 }, (_, i) => day(i));
const random = mulberry32(3);
const close = dates.reduce<number[]>((out) => [...out, (out.at(-1) ?? 100) * (0.97 + random() * 0.062)], []);
const base: LabSettings = { rule: "cross", fast: 3, slow: 10, start: day(30), end: day(150), buyCost: 0.001, sellCost: 0.004 };

describe("strategy lab", () => {
  it("matches a separate day-by-day account", () => {
    const result = runLab(dates, close, base)!;
    const average = (end: number, n: number) => close.slice(end - n + 1, end + 1).reduce((a, b) => a + b, 0) / n;
    let equity = 100, held = 0, trades = 0;
    for (let i = 31; i <= 150; i += 1) {
      const want = average(i - 1, 3) > average(i - 1, 10) ? 1 : 0;
      const cost = want > held ? 0.001 : want < held ? 0.004 : 0;
      if (want > held) trades += 1;
      equity *= 1 + want * (close[i]! / close[i - 1]! - 1) - cost;
      held = want;
    }
    expect(result.equity.at(-1)).toBeCloseTo(equity, 9);
    expect(result.trades).toHaveLength(trades);
    expect(trades).toBeGreaterThan(3);
    expect(result.hold.at(-1)).toBeCloseTo((100 * close[150]!) / close[30]!, 9);
    expect(result.dates).toHaveLength(result.equity.length);
  });

  it("lists trades that multiply to the total return", () => {
    for (const rule of ["cross", "momentum"] as const) for (const end of [day(120), day(150), day(199)]) {
      const result = runLab(dates, close, { ...base, rule, end, sellCost: 0.02 })!;
      expect(result.trades.length).toBeGreaterThan(1);
      expect(result.trades.reduce((total, t) => total * (1 + t.net), 1) - 1).toBeCloseTo(result.strategy.total, 12);
    }
  });

  it("agrees with exact integer arithmetic when averages are often equal", () => {
    // Prices in whole cents within a narrow range, so many averages tie exactly.
    const step = mulberry32(5);
    const cents = dates.map(() => 3330 + Math.floor(step() * 4));
    for (const [fast, slow] of [[1, 2], [1, 3], [2, 3], [5, 10]] as const) {
      const sum = (end: number, n: number) => cents.slice(end - n + 1, end + 1).reduce((a, b) => a + b, 0);
      const long = (i: number) => sum(i, fast) * slow > sum(i, slow) * fast;
      const entries: string[] = [];
      for (let i = 30; i < 150; i += 1) if (long(i) && (i === 30 || !long(i - 1))) entries.push(day(i));
      expect(runLab(dates, cents.map((c) => c / 100), { ...base, fast, slow })!.trades.map((t) => t.entry)).toEqual(entries);
    }
  });

  it("does not react to prices after the period ends", () => {
    for (const rule of ["cross", "momentum"] as const) {
      const shocked = close.map((p, i) => (i > 150 ? p * 50 : p));
      expect(runLab(dates, shocked, { ...base, rule })).toEqual(runLab(dates, close, { ...base, rule }));
    }
  });

  it("earns nothing on the day a signal appears", () => {
    const flat = dates.map((_, i) => (i < 100 ? 100 : 200));
    // The jump on day 100 triggers the signal; the position only starts the next day.
    const result = runLab(dates, flat, { ...base, rule: "momentum", slow: 5, buyCost: 0, sellCost: 0 })!;
    expect(result.strategy.total).toBe(0);
    expect(result.benchmark.total).toBe(1);
    expect(result.trades[0]).toMatchObject({ entry: day(100), entryPrice: 200 });
  });

  it("never does better with higher costs", () => {
    const totals = [0, 0.001, 0.005, 0.02].map((cost) => runLab(dates, close, { ...base, buyCost: cost, sellCost: cost })!.strategy.total);
    expect([...totals].sort((a, b) => b - a)).toEqual(totals);
  });

  it("handles halted prices and refuses invalid settings", () => {
    const halted = runLab(dates, dates.map(() => 50), base)!;
    expect(halted.strategy).toMatchObject({ total: 0, volatility: 0, sharpe: null });
    expect(halted.trades).toEqual([]);
    for (const patch of [{ fast: 10 }, { slow: 0 }, { fast: 1.5 }, { start: day(149) }, { start: "2030-01-01" }, { buyCost: -1 }, { sellCost: Number.NaN }])
      expect(runLab(dates, close, { ...base, ...patch })).toBeNull();
    expect(runLab(dates, close.with(5, 0), base)).toBeNull();
  });
});
