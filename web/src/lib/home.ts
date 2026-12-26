import type { Summary, SummarySymbol } from "./types";

export interface Finding {
  n: number;
  pboCount: number;
  overfit: number;
  losing: number;
  stressed: number;
}

/** Cross-symbol headline counted from the summary; the control series is excluded. */
export function homeFinding(summary: Summary): Finding | null {
  const symbols = summary.symbols.filter((s) => !s.is_control);
  if (symbols.length === 0) return null;
  const pbo = symbols.flatMap((s) => (s.pbo === null ? [] : [s.pbo]));
  return {
    n: symbols.length,
    pboCount: pbo.length,
    overfit: pbo.filter((p) => p >= 0.5).length,
    losing: symbols.filter((s) => s.oos_sharpe_stitched < s.buy_hold_sharpe_oos).length,
    stressed: symbols.filter((s) => s.tense).length,
  };
}

export interface Close { date: string; up: number; down: number; flat: number; whole: boolean; lines: [string, string] }

/** The last close in one sentence: the whole market when the exchange file was read, otherwise only the stocks tracked here. */
export function homeClose(summary: Summary): Close | null {
  const { market } = summary;
  const tracked = summary.symbols.filter((s) => !s.is_control);
  const count = (sign: number) => tracked.filter((s) => s.change !== null && s.change * sign > 0).length;
  const day = market ?? { date: summary.date, up: count(1), down: count(-1), flat: tracked.length - count(1) - count(-1), taiex: null, taiex_change: null };
  if (day.up + day.down + day.flat === 0) return null;
  const figure = (n: number) => `${n.toLocaleString("en-US")} 檔`;
  const { taiex, taiex_change: change } = day;
  const before = taiex !== null && change !== null ? taiex - change : 0;
  let first = day.up === day.down ? "漲跌家數相同，" : day.up > day.down ? "漲多跌少，" : "跌多漲少，";
  if (before > 0) {
    const percent = (change! / before) * 100;
    const shown = Math.abs(percent).toFixed(2);
    first = shown === "0.00" ? "加權指數持平，" : `加權指數${percent > 0 ? "漲" : "跌"} ${shown}%，`;
  }
  return { date: day.date, up: day.up, down: day.down, flat: day.flat, whole: Boolean(market), lines: [first, `${figure(day.up)}上漲、${figure(day.down)}下跌`] };
}

export const HOME_QUOTES = 4;
/** Shown until the reader has a watchlist: the market ETF and widely held stocks. */
export const COMMON = ["0050", "2330", "2317", "2454"];

/** The first saved symbols the data still covers, or the common ones when there are none. */
export function homeQuotes(summary: Summary | null, saved: readonly string[]): { quotes: SummarySymbol[]; own: boolean } {
  if (!summary) return { quotes: [], own: false };
  const known = new Map(summary.symbols.filter((s) => !s.is_control).map((s) => [s.symbol, s]));
  const pick = (ids: readonly string[]) => ids.flatMap((id) => known.get(id) ?? []).slice(0, HOME_QUOTES);
  const own = pick(saved);
  return own.length ? { quotes: own, own: true } : { quotes: pick(COMMON), own: false };
}
