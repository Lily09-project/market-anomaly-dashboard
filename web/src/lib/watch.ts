import { drawdowns, mostVolatileState, rollingVolatility } from "./market";
import { simpleReturns } from "./rollingRisk";
import type { Overview, Regimes } from "./types";

export const WATCH_KEY = "market:watch";
export const WATCH_LIMIT = 20;
/** Trading days behind the "20 日" columns. */
const MONTH = 20;
const TREND_DAYS = 60;

export interface WatchRow {
  symbol: string;
  name: string;
  close: number;
  day: number | null;
  month: number | null;
  volatility: number | null;
  drawdown: number;
  state: number | null;
  stateDays: number | null;
  /** The current state is the symbol's own most volatile one. */
  tense: boolean;
  trend: number[];
}

export const WATCH_SORTS = ["added", "day", "month", "volatility", "drawdown"] as const;
export type WatchSort = (typeof WATCH_SORTS)[number];

const changeOver = (close: readonly number[], days: number): number | null => {
  const now = close.at(-1), before = close.at(-1 - days);
  return now !== undefined && before !== undefined && before > 0 ? now / before - 1 : null;
};

/** One row per saved symbol that the data still covers, in the saved order; the random control series is no holding. */
export function watchRows(overview: Overview, regimes: Pick<Regimes, "symbols">, ids: readonly string[]): WatchRow[] {
  const known = new Map(overview.symbols.filter((s) => !s.is_control).map((s) => [s.symbol, s]));
  return ids.flatMap((id) => {
    const s = known.get(id);
    const close = s?.close.at(-1);
    if (!s || close === undefined) return [];
    const regime = regimes.symbols[id];
    return [{
      symbol: id, name: s.name, close,
      day: changeOver(s.close, 1),
      month: changeOver(s.close, MONTH),
      // Simple returns, as on the risk and comparison pages, so the same figure reads the same everywhere.
      volatility: rollingVolatility(simpleReturns(s.close.slice(-MONTH - 1)), MONTH).at(-1) ?? null,
      drawdown: drawdowns(s.close).at(-1)!,
      state: regime?.current.state ?? null,
      stateDays: regime?.current.days ?? null,
      tense: regime !== undefined && regime.current.state === mostVolatileState(regime.vol_annual),
      trend: s.close.slice(-TREND_DAYS),
    }];
  });
}

/** Largest first, except drawdown, where the deepest fall comes first; missing figures go last. */
export function sortWatch(rows: readonly WatchRow[], sort: WatchSort): WatchRow[] {
  if (sort === "added") return [...rows];
  const sign = sort === "drawdown" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = a[sort], y = b[sort];
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return sign * (x - y);
  });
}

/** Direction as displayed: a change that rounds to 0.00% is neither up nor down. */
export const directionOf = (change: number | null) => (change === null ? 0 : Math.sign(Number((change * 100).toFixed(2))));

export function watchHeadline(rows: readonly WatchRow[]): string {
  const up = rows.filter((r) => directionOf(r.day) > 0).length;
  const down = rows.filter((r) => directionOf(r.day) < 0).length;
  if (!up && !down) return `${rows.length} 檔自選，價格都沒有變動`;
  return `${rows.length} 檔自選，${[up && `${up} 檔上漲`, down && `${down} 檔下跌`].filter(Boolean).join("、")}`;
}
