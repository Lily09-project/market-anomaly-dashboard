import { formatMoney } from "./bought";
import type { Summary, TwseMarket } from "./types";

/** What the reader owns, kept as "symbol|shares|cost per share" in this browser only. */
export const HOLDINGS_KEY = "market:holdings";
export const HOLDINGS_LIMIT = 30;
export const SHARE_LIMITS = [1, 100_000_000] as const;
export const COST_LIMITS = [0.01, 1_000_000] as const;

export interface Holding { symbol: string; shares: number; cost: number }

const within = (value: number, [low, high]: readonly [number, number]) => Number.isFinite(value) && value >= low && value <= high;
export const validShares = (value: number) => Number.isInteger(value) && within(value, SHARE_LIMITS);
export const validCost = (value: number) => within(value, COST_LIMITS);

export const encodeHoldings = (holdings: readonly Holding[]) => holdings.map((h) => `${h.symbol}|${h.shares}|${h.cost}`);

/** Entries another version or another program wrote badly are left out, not guessed at. */
export function decodeHoldings(saved: readonly string[]): Holding[] {
  const seen = new Map<string, Holding>();
  for (const entry of saved) {
    const [symbol = "", shares, cost, ...rest] = entry.split("|");
    const holding = { symbol, shares: Number(shares), cost: Number(cost) };
    if (!rest.length && /^[0-9A-Z]{4,8}$/.test(symbol) && validShares(holding.shares) && validCost(holding.cost) && !seen.has(symbol)) seen.set(symbol, holding);
  }
  return [...seen.values()].slice(0, HOLDINGS_LIMIT);
}

/** A second purchase of the same stock joins the first at the average cost. Null when the result would be out of range. */
export function addHolding(holdings: readonly Holding[], lot: Holding): Holding[] | null {
  const at = holdings.findIndex((h) => h.symbol === lot.symbol);
  if (at < 0) return holdings.length < HOLDINGS_LIMIT ? [...holdings, lot] : null;
  const old = holdings[at]!;
  const shares = old.shares + lot.shares;
  if (!validShares(shares)) return null;
  const cost = Number(((old.shares * old.cost + lot.shares * lot.cost) / shares).toFixed(4));
  return holdings.map((h, i) => (i === at ? { symbol: h.symbol, shares, cost } : h));
}

export interface Quote { symbol: string; name: string; close: number; previous: number | null; date: string; tracked: boolean }

/** Closing prices by code: every listed security, filled in with the site's own stocks when the exchange file is missing. */
export function quoteBook(summary: Summary, market: TwseMarket | null): Map<string, Quote> {
  const tracked = new Set(summary.symbols.filter((s) => !s.is_control).map((s) => s.symbol));
  const book = new Map<string, Quote>();
  for (const [symbol, name, close, change] of market?.trade_date ? market.rows : []) {
    if (close !== null && close > 0) book.set(symbol, { symbol, name, close, previous: change !== null && close - change > 0 ? close - change : null, date: market!.trade_date!, tracked: tracked.has(symbol) });
  }
  for (const s of summary.symbols) {
    if (!s.is_control && s.close > 0 && !book.has(s.symbol)) book.set(s.symbol, { symbol: s.symbol, name: s.name, close: s.close, previous: s.change !== null && s.change > -1 ? s.close / (1 + s.change) : null, date: summary.date, tracked: true });
  }
  return book;
}

export interface HoldingRow extends Holding, Pick<Quote, "name" | "close" | "date" | "tracked"> {
  value: number;
  gain: number;
  gainRate: number;
  /** Change on the last trading day, in dollars and as a rate; null when the day's change is not published. */
  day: number | null;
  dayRate: number | null;
  /** Share of everything that could be priced. */
  weight: number;
}

export interface Portfolio {
  /** Largest value first. */
  rows: HoldingRow[];
  /** Held, but without a published close. */
  missing: Holding[];
  paid: number;
  value: number;
  gain: number;
  gainRate: number;
  day: number | null;
  dayRate: number | null;
}

export function valuePortfolio(holdings: readonly Holding[], book: ReadonlyMap<string, Quote>): Portfolio {
  const priced = holdings.flatMap((h) => {
    const quote = book.get(h.symbol);
    if (!quote) return [];
    const value = h.shares * quote.close, paid = h.shares * h.cost;
    const day = quote.previous === null ? null : h.shares * (quote.close - quote.previous);
    return [{
      ...h, name: quote.name, close: quote.close, date: quote.date, tracked: quote.tracked,
      value, gain: value - paid, gainRate: quote.close / h.cost - 1, day, dayRate: quote.previous === null ? null : quote.close / quote.previous - 1,
    }];
  });
  const sum = (pick: (row: (typeof priced)[number]) => number) => priced.reduce((total, row) => total + pick(row), 0);
  const value = sum((r) => r.value), paid = sum((r) => r.shares * r.cost);
  const moved = priced.filter((r) => r.day !== null);
  const day = moved.length ? moved.reduce((total, r) => total + r.day!, 0) : null;
  const before = moved.reduce((total, r) => total + r.value - r.day!, 0);
  return {
    rows: priced.map((r) => ({ ...r, weight: r.value / value })).sort((a, b) => b.value - a.value),
    missing: holdings.filter((h) => !book.has(h.symbol)),
    paid, value, gain: value - paid, gainRate: paid > 0 ? value / paid - 1 : 0, day, dayRate: day === null ? null : day / before,
  };
}

/** "賺 12.3%", "賠 4.0%", or no change once rounded. */
export function outcomeText(rate: number): string {
  const percent = Math.abs(rate * 100).toFixed(1);
  return percent === "0.0" ? "幾乎沒賺沒賠" : `${rate > 0 ? "賺" : "賠"} ${percent}%`;
}

/** "+1.2 萬元", "-350 元", "0 元". */
export function signedMoney(value: number): string {
  if (Math.round(value) === 0) return "0 元";
  return `${value > 0 ? "+" : "-"}${formatMoney(Math.abs(value))}`;
}

/** The holding that moved the total most on the last day. */
export function biggestMove(rows: readonly HoldingRow[]): HoldingRow | null {
  const moved = rows.filter((r) => r.day !== null && Math.round(r.day) !== 0);
  return moved.length ? moved.reduce((most, r) => (Math.abs(r.day!) > Math.abs(most.day!) ? r : most)) : null;
}
