import { describe, expect, it } from "vitest";
import { addHolding, biggestMove, decodeHoldings, encodeHoldings, HOLDINGS_LIMIT, outcomeText, quoteBook, signedMoney, valuePortfolio, type Holding } from "./holdings";
import type { MarketRow, Summary, TwseMarket } from "./types";

const lot = (symbol: string, shares: number, cost: number): Holding => ({ symbol, shares, cost });
const row = (code: string, name: string, close: number | null, change: number | null): MarketRow => [code, name, close, change, null, null, null, null, null, null, null];
const market = (rows: MarketRow[], trade_date: string | null = "2026-12-24"): TwseMarket => ({ status: "ok", trade_date, columns: [], rows, sources: [] });
const tracked = { is_control: false, tense: false, pbo: null, oos_sharpe_stitched: 0, buy_hold_sharpe_oos: 0 };
const summary: Summary = {
  date: "2026-12-23",
  symbols: [
    { ...tracked, symbol: "2330", name: "台積電", close: 2000, change: 0.01 },
    { ...tracked, symbol: "2317", name: "鴻海", close: 110, change: 0.1 },
    { ...tracked, symbol: "RANDOM", name: "對照", close: 5, change: 0, is_control: true },
  ],
};
const book = quoteBook(summary, market([row("2330", "台積電", 2120, 55), row("1101", "台泥", 25, null), row("9999", "停牌", null, null)]));

describe("the saved list", () => {
  it("comes back as it was stored", () => {
    const held = [lot("2330", 1000, 580.5), lot("00878", 37, 21.33)];
    expect(decodeHoldings(encodeHoldings(held))).toEqual(held);
  });
  it("drops entries it cannot read instead of guessing", () => {
    expect(decodeHoldings(["2330|1000|580", "2330|5|5", "2317|0|10", "2317|1.5|10", "2317|10|0", "2317|10", "2317|10|5|9", "<b>|1|1", "1101|x|3", "0050|20|100"])).toEqual([lot("2330", 1000, 580), lot("0050", 20, 100)]);
  });
  it("averages the cost of a second purchase and refuses what does not fit", () => {
    const held = [lot("2330", 1000, 500), lot("1101", 10, 30)];
    expect(addHolding(held, lot("2330", 3000, 900))).toEqual([lot("2330", 4000, 800), held[1]]);
    expect(addHolding(held, lot("2317", 5, 100))).toHaveLength(3);
    expect(addHolding([lot("2330", 99_999_999, 1)], lot("2330", 2, 1))).toBeNull();
    const full = Array.from({ length: HOLDINGS_LIMIT }, (_, i) => lot(String(1000 + i), 1, 1));
    expect(addHolding(full, lot("9000", 1, 1))).toBeNull();
    expect(addHolding(full, lot("1000", 1, 3))).toHaveLength(HOLDINGS_LIMIT);
  });
});

describe("prices", () => {
  it("prefers the exchange file and fills the gaps with the tracked stocks", () => {
    expect(book.get("2330")).toEqual({ symbol: "2330", name: "台積電", close: 2120, previous: 2065, date: "2026-12-24", tracked: true });
    expect(book.get("1101")).toMatchObject({ previous: null, tracked: false });
    expect(book.get("2317")).toMatchObject({ close: 110, date: "2026-12-23", tracked: true });
    expect(book.get("2317")!.previous).toBeCloseTo(100);
    expect(book.has("9999")).toBe(false);
    expect(book.has("RANDOM")).toBe(false);
  });
  it("still works without the exchange file", () => {
    expect([...quoteBook(summary, null).keys()]).toEqual(["2330", "2317"]);
    expect([...quoteBook(summary, market([row("1101", "台泥", 25, 1)], null)).keys()]).toEqual(["2330", "2317"]);
  });
});

describe("the portfolio", () => {
  const portfolio = valuePortfolio([lot("1101", 1000, 50), lot("2330", 100, 1000), lot("9999", 10, 10)], book);
  it("adds up what could be priced and names what could not", () => {
    expect(portfolio).toMatchObject({ paid: 150_000, value: 237_000, gain: 87_000, day: 5500 });
    expect(portfolio.gainRate).toBeCloseTo(0.58);
    // The day's rate covers only the stock whose change was published.
    expect(portfolio.dayRate).toBeCloseTo(5500 / 206_500);
    expect(portfolio.missing).toEqual([lot("9999", 10, 10)]);
    expect(portfolio.rows.map((r) => [r.symbol, r.gain, r.day])).toEqual([["2330", 112_000, 5500], ["1101", -25_000, null]]);
    expect(portfolio.rows.reduce((sum, r) => sum + r.weight, 0)).toBeCloseTo(1);
    expect(biggestMove(portfolio.rows)?.symbol).toBe("2330");
  });
  it("has nothing to say about an empty list", () => {
    expect(valuePortfolio([], book)).toMatchObject({ rows: [], missing: [], value: 0, gainRate: 0, day: null, dayRate: null });
    expect(biggestMove([])).toBeNull();
  });
});

describe("wording", () => {
  it("never shows a sign or a verdict for a change that rounds away", () => {
    expect([outcomeText(0.1234), outcomeText(-0.04), outcomeText(0.0004), outcomeText(-0.0004)]).toEqual(["賺 12.3%", "賠 4.0%", "幾乎沒賺沒賠", "幾乎沒賺沒賠"]);
    expect([signedMoney(12_345), signedMoney(-350), signedMoney(0.4), signedMoney(-0.4)]).toEqual(["+1.2 萬元", "-350 元", "0 元", "0 元"]);
  });
});
