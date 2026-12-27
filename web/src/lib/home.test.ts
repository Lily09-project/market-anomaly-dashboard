import { describe, expect, it } from "vitest";
import { homeClose, homeFinding, homeLeaders, homeQuotes, turnoverText } from "./home";
import type { MarketDay, SummarySymbol } from "./types";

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

describe("homeClose", () => {
  const symbols = [item("0050", { change: 0.02 }), item("2330", { change: -0.01 }), item("2317", { change: 0.001 }), item("2454", { change: 0 }), item("2881", { change: null }), item("RANDOM", { is_control: true, change: 0.5 })];
  const market = { date: "2026-12-24", up: 876, down: 1362, flat: 168, taiex: 38040.02, taiex_change: 768.89 };
  it("gives the index and the whole market when the exchange file was read", () => {
    expect(homeClose({ date: "2026-12-23", market, symbols })).toEqual({ date: "2026-12-24", up: 876, down: 1362, flat: 168, whole: true, lines: ["加權指數漲 2.06%，", "876 檔上漲、1,362 檔下跌"] });
    expect(homeClose({ date: "x", market: { ...market, taiex_change: -768.89 }, symbols })!.lines[0]).toBe("加權指數跌 1.98%，");
    expect(homeClose({ date: "x", market: { ...market, taiex_change: 0.4 }, symbols })!.lines[0]).toBe("加權指數持平，");
  });
  it("compares the counts when the index is missing", () => {
    expect(homeClose({ date: "x", market: { ...market, taiex: null, taiex_change: null }, symbols })!.lines[0]).toBe("跌多漲少，");
    expect(homeClose({ date: "x", market: { ...market, up: 5, down: 5, taiex_change: null }, symbols })!.lines[0]).toBe("漲跌家數相同，");
  });
  it("falls back to the tracked stocks, without the control and without guessing a missing change", () => {
    expect(homeClose({ date: "2026-12-24", market: null, symbols })).toMatchObject({ date: "2026-12-24", up: 2, down: 1, flat: 2, whole: false, lines: ["漲多跌少，", "2 檔上漲、1 檔下跌"] });
    expect(homeClose({ date: "x", symbols: [symbols.at(-1)!] })).toBeNull();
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

describe("homeLeaders", () => {
  const day = (leaders?: MarketDay["leaders"]): MarketDay => ({ date: "2026-12-24", up: 1, down: 1, flat: 0, taiex: null, taiex_change: null, leaders });
  const symbols = [item("2330"), item("RANDOM", { is_control: true })];
  it("names the ranked stocks and says which have their own page", () => {
    const leaders = homeLeaders({ date: "2026-12-24", symbols, market: day({ up: [["6108", "競國", 48.95, 0.1, 271520027]], down: [["RANDOM", "對照", 1, -0.1, null]], active: [["2330", "台積電", 1500, 0.01, 6.3e10]] }) })!;
    expect(leaders.up).toEqual([{ symbol: "6108", name: "競國", close: 48.95, change: 0.1, value: 271520027, tracked: false }]);
    expect([leaders.down[0]!.tracked, leaders.active[0]!.tracked]).toEqual([false, true]);
  });
  it("has nothing to show without the exchange file, in older files, or on an empty day", () => {
    for (const market of [undefined, null, day(), day({ up: [], down: [], active: [] })]) expect(homeLeaders({ date: "2026-12-24", symbols, market })).toBeNull();
  });
});

it("writes turnover the way it is read out", () => {
  expect([102_438_000_000, 315_000_000, 1e8, 99_994_999, 38_908, null].map(turnoverText)).toEqual(["1,024 億", "3.2 億", "1 億", "9,999 萬", "4 萬", "—"]);
});
