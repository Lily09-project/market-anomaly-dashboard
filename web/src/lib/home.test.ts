import { describe, expect, it } from "vitest";
import { homeFinding, homeQuotes } from "./home";
import type { SummarySymbol } from "./types";

const item = (symbol: string, over: Partial<SummarySymbol> = {}): SummarySymbol => ({
  symbol, name: symbol, is_control: false, close: 10, change: 0.01, tense: false, pbo: 0.2, oos_sharpe_stitched: 1, buy_hold_sharpe_oos: 0.5, ...over,
});

describe("homeFinding", () => {
  it("counts each verdict over the real symbols only", () => {
    const symbols = [
      item("0050", { oos_sharpe_stitched: 0.4, tense: true }),
      item("2330", { pbo: 0.5 }),
      item("2317", { pbo: null, oos_sharpe_stitched: 0.5 }),
      item("RANDOM", { is_control: true, pbo: 0.9, oos_sharpe_stitched: -1, tense: true }),
    ];
    // A tie with buy and hold is not a loss, and a missing PBO is not counted as low.
    expect(homeFinding({ date: "2026-12-24", symbols })).toEqual({ n: 3, pboCount: 2, overfit: 1, losing: 1, stressed: 1 });
  });
  it("has no finding without symbols", () => {
    expect(homeFinding({ date: "2026-12-24", symbols: [item("RANDOM", { is_control: true })] })).toBeNull();
  });
});

describe("homeQuotes", () => {
  const summary = { date: "2026-12-24", symbols: ["0050", "1101", "2317", "2330", "2454", "2881"].map((s) => item(s)) };
  it("shows the first saved symbols in their saved order", () => {
    const { quotes, own } = homeQuotes(summary, ["2881", "GONE", "1101", "2330", "0050", "2454"]);
    expect(own).toBe(true);
    expect(quotes.map((q) => q.symbol)).toEqual(["2881", "1101", "2330", "0050"]);
  });
  it("falls back to common symbols when nothing saved is covered", () => {
    expect(homeQuotes(summary, ["GONE"])).toMatchObject({ own: false });
    expect(homeQuotes(summary, []).quotes.map((q) => q.symbol)).toEqual(["0050", "2330", "2317", "2454"]);
    expect(homeQuotes(null, ["2330"]).quotes).toEqual([]);
  });
});
