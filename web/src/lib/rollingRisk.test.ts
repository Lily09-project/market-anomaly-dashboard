import { describe, expect, it } from "vitest";
import { drawdownEpisodes, performanceByState, poolBreadth, rollingRelative, simpleReturns, worstWindows } from "./rollingRisk";
import { mulberry32 } from "./rng";

describe("rolling risk", () => {
  it("finds the exact beta and correlation of a scaled series and has no value before the window fills", () => {
    const base = [0.01, -0.02, 0.03, 0, -0.01];
    const rows = rollingRelative(base.map((r) => 2 * r + 0.001), base, 3);
    expect(rows.slice(0, 2)).toEqual(Array(2).fill({ correlation: null, beta: null, volatility: null }));
    for (const row of rows.slice(2)) {
      expect(row.beta).toBeCloseTo(2);
      expect(row.correlation).toBeCloseTo(1);
    }
    // Sample deviation of the last three benchmark returns, annualised.
    const last = [0.03, 0, -0.01], mean = 0.02 / 3;
    expect(rollingRelative(base, base, 3)[4]!.volatility).toBeCloseTo(Math.sqrt(last.reduce((s, r) => s + (r - mean) ** 2, 0) / 2 * 252));
  });

  it("gives no beta or correlation for a halted series", () => {
    const rows = rollingRelative([0.01, 0.02, 0.01], [0, 0, 0], 3);
    expect(rows[2]).toMatchObject({ beta: null, correlation: null });
    expect(rollingRelative([0, 0, 0], [0.01, 0.02, 0.01], 3)[2]).toEqual({ volatility: 0, beta: 0, correlation: null });
  });

  it("never changes past values when later days are removed", () => {
    const random = mulberry32(7);
    const a = Array.from({ length: 80 }, () => random() - 0.5), b = Array.from({ length: 80 }, () => random() - 0.5);
    const full = rollingRelative(a, b, 20);
    for (const cut of [25, 50, 79]) expect(rollingRelative(a.slice(0, cut), b.slice(0, cut), 20)).toEqual(full.slice(0, cut));
  });

  it("lists falls with their trough and recovery, and keeps an open one open", () => {
    const episodes = drawdownEpisodes([100, 90, 95, 100, 120, 60, 80]);
    expect(episodes).toEqual([
      { peak: 4, trough: 5, recovery: null, depth: -0.5, toTrough: 1, toRecovery: null },
      { peak: 0, trough: 1, recovery: 3, depth: 90 / 100 - 1, toTrough: 1, toRecovery: 2 },
    ]);
    expect(drawdownEpisodes([1, 2, 3])).toEqual([]);
    expect(drawdownEpisodes([5, 5, 5])).toEqual([]);
  });

  it("matches a brute-force maximum drawdown on random paths", () => {
    const random = mulberry32(11);
    for (let run = 0; run < 100; run += 1) {
      const close = [100];
      for (let i = 0; i < 60; i += 1) close.push(close.at(-1)! * (0.95 + random() * 0.1));
      let worst = 0;
      for (let i = 0; i < close.length; i += 1) for (let j = i; j < close.length; j += 1) worst = Math.min(worst, close[j]! / close[i]! - 1);
      const episodes = drawdownEpisodes(close);
      expect(episodes[0]?.depth ?? 0).toBeCloseTo(worst, 12);
      for (const e of episodes) if (e.recovery !== null) expect(close[e.recovery]!).toBeGreaterThanOrEqual(close[e.peak]!);
    }
  });

  it("splits every day into exactly one state", () => {
    const stats = performanceByState([0.01, -0.02, 0.03, 0.01], [0, 1, 0, 2], 4);
    expect(stats.map((s) => s.days)).toEqual([2, 1, 1, 0]);
    expect(stats[0]).toMatchObject({ mean: 0.02 * 252, worst: 0.01, positive: 1 });
    expect(stats[1]).toMatchObject({ volatility: null, sharpe: null });
  });

  it("picks worst windows without overlap and never lists a gain", () => {
    const close = [100, 80, 60, 70, 90, 100, 85, 95, 120];
    const windows = worstWindows(close, 2, 3);
    expect(windows[0]).toEqual({ start: 0, end: 2, change: 60 / 100 - 1 });
    for (const [i, a] of windows.entries()) for (const b of windows.slice(i + 1)) expect(a.end <= b.start || b.end <= a.start).toBe(true);
    expect(windows.every((w) => w.change < 0)).toBe(true);
    expect(worstWindows([1, 2, 3, 4], 2, 3)).toEqual([]);
  });

  it("measures breadth only once the average exists, and a flat price is not above it", () => {
    expect(poolBreadth([[1, 2, 3], [3, 2, 1], [5, 5, 5]], 2)).toEqual([null, 1 / 3, 1 / 3]);
    expect(simpleReturns([100, 110, 99])).toEqual([110 / 100 - 1, 99 / 110 - 1]);
  });
});
