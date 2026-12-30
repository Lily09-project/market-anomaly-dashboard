import { rollingVolatility } from "./market";
import { simpleReturns } from "./rollingRisk";
import type { Holding } from "./holdings";
import type { Overview } from "./types";

export type TrendPeriod = "3m" | "1y" | "all";
const MONTHS: Record<TrendPeriod, number | null> = { "3m": 3, "1y": 12, all: null };

/** The last close on or before the same day some months earlier: "a year ago" by the calendar, not by a count of trading days. */
export function trendStart(dates: readonly string[], period: TrendPeriod): number {
  const months = MONTHS[period], last = dates.at(-1);
  if (months === null || !last) return 0;
  const [year, month, day] = last.split("-").map(Number) as [number, number, number];
  const first = new Date(Date.UTC(year, month - 1 - months, 1));
  // 31 May less three months is the last day of February, not 3 March.
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const target = `${first.toISOString().slice(0, 8)}${String(Math.min(day, days)).padStart(2, "0")}`;
  return Math.max(0, dates.findLastIndex((date) => date <= target));
}

export interface HoldingsTrend {
  dates: string[];
  /** What today's shares were worth at each close. */
  value: number[];
  /** Money put into the holdings that have a price history. */
  paid: number;
  /** value at the end over value at the start, minus 1. */
  change: number;
  /** Annualised volatility from the daily returns over this period. */
  volatility: number | null;
  high: { date: string; value: number };
  low: { date: string; value: number };
  /** The deepest fall from an earlier high; null when the value never fell. */
  drop: { from: string; to: string; rate: number } | null;
  /** Codes included and left out for want of a price history. */
  covered: string[];
  left: string[];
}

/** Today's shares valued at past closes. Closes are adjusted for splits, so the present number of shares applies throughout. */
export function holdingsTrend(holdings: readonly Holding[], overview: Pick<Overview, "dates" | "symbols">, period: TrendPeriod): HoldingsTrend | null {
  const history = new Map(overview.symbols.filter((s) => !s.is_control && s.close.length === overview.dates.length).map((s) => [s.symbol, s.close]));
  const held = holdings.filter((h) => history.has(h.symbol));
  const start = trendStart(overview.dates, period);
  const dates = overview.dates.slice(start);
  if (!held.length || dates.length < 2) return null;
  const value = dates.map((_, i) => held.reduce((sum, h) => sum + h.shares * history.get(h.symbol)![start + i]!, 0));
  if (!value.every((v) => Number.isFinite(v) && v > 0)) return null;
  let high = 0, low = 0, peak = 0;
  let drop: HoldingsTrend["drop"] = null;
  value.forEach((v, i) => {
    if (v > value[high]!) high = i;
    if (v < value[low]!) low = i;
    if (v > value[peak]!) peak = i;
    const rate = v / value[peak]! - 1;
    if (rate < (drop?.rate ?? 0)) drop = { from: dates[peak]!, to: dates[i]!, rate };
  });
  const at = (i: number) => ({ date: dates[i]!, value: value[i]! });
  const returns = simpleReturns(value);
  const volatility = returns.length >= 20 ? rollingVolatility(returns, returns.length).at(-1) ?? null : null;
  return {
    dates, value, volatility, paid: held.reduce((sum, h) => sum + h.shares * h.cost, 0), change: value.at(-1)! / value[0]! - 1, high: at(high), low: at(low), drop,
    covered: held.map((h) => h.symbol), left: holdings.filter((h) => !history.has(h.symbol)).map((h) => h.symbol),
  };
}
