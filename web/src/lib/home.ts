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

export const HOME_QUOTES = 4;
/** Shown until the reader has a watchlist: the market ETF and widely held stocks. */
const COMMON = ["0050", "2330", "2317", "2454"];

/** The first saved symbols the data still covers, or the common ones when there are none. */
export function homeQuotes(summary: Summary | null, saved: readonly string[]): { quotes: SummarySymbol[]; own: boolean } {
  if (!summary) return { quotes: [], own: false };
  const known = new Map(summary.symbols.filter((s) => !s.is_control).map((s) => [s.symbol, s]));
  const pick = (ids: readonly string[]) => ids.flatMap((id) => known.get(id) ?? []).slice(0, HOME_QUOTES);
  const own = pick(saved);
  return own.length ? { quotes: own, own: true } : { quotes: pick(COMMON), own: false };
}
