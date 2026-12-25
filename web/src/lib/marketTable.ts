import { inRanges, type MarketRanges } from "./marketFilters";
import type { MarketKind, MarketSort } from "./router";
import type { MarketRow } from "./types";

export const COLUMN_INDEX: Record<MarketSort, number> = {
  code: 0,
  change_pct: 4,
  value_twd: 5,
  pe: 6,
  dividend_yield_pct: 7,
  pb: 8,
  margin_change: 10,
};

/** Taiwan ETF codes start with 00; every other listed code is treated as a stock. */
export const isEtf = (code: string) => code.startsWith("00");

/** Search code or name, filter by kind and sort; missing values always sink to the end. */
export function selectMarketRows(rows: MarketRow[], { q, sort = "code", desc = false, kind, ranges }: { q?: string; sort?: MarketSort; desc?: boolean; kind?: MarketKind; ranges?: MarketRanges }): MarketRow[] {
  const needle = q?.trim().toLowerCase() ?? "";
  const index = COLUMN_INDEX[sort];
  const direction = desc ? -1 : 1;
  return rows
    .filter((r) => (kind === undefined ? true : kind === "etf" ? isEtf(r[0]) : !isEtf(r[0])))
    .filter((r) => !needle || r[0].toLowerCase().includes(needle) || r[1].toLowerCase().includes(needle))
    .filter((r) => inRanges(r, ranges))
    .slice()
    .sort((a, b) => {
      const x = a[index];
      const y = b[index];
      if (x === null || x === undefined) return y === null || y === undefined ? a[0].localeCompare(b[0]) : 1;
      if (y === null || y === undefined) return -1;
      const order = typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number);
      return order === 0 ? a[0].localeCompare(b[0]) : order * direction;
    });
}

/** Advancers, decliners and the rest (flat or no change data), plus total turnover in TWD. */
export function marketBreadth(rows: MarketRow[]): { up: number; down: number; flat: number; value: number } {
  let up = 0;
  let down = 0;
  let value = 0;
  for (const r of rows) {
    const change = r[4];
    if (change !== null && change > 0) up += 1;
    else if (change !== null && change < 0) down += 1;
    value += r[5] ?? 0;
  }
  return { up, down, flat: rows.length - up - down, value };
}

/** Upper bounds (TWD) of the turnover bands; the last band is open-ended. A value on a bound goes to the higher band. */
export const TURNOVER_BOUNDS = [1e7, 1e8, 1e9, 1e10] as const;

/** Securities and total turnover per band. Zero turnover counts in the lowest band; missing values are left out. */
export function turnoverBands(rows: MarketRow[]): { count: number; value: number }[] {
  const bands = Array.from({ length: TURNOVER_BOUNDS.length + 1 }, () => ({ count: 0, value: 0 }));
  for (const row of rows) {
    const value = row[5];
    if (value === null || value === undefined) continue;
    const band = bands[TURNOVER_BOUNDS.filter((bound) => value >= bound).length]!;
    band.count += 1;
    band.value += value;
  }
  return bands;
}

/** Signed returns, ordered from losses to gains. Exact thresholds go outward. */
export function moveCounts(rows: MarketRow[]): number[] {
  const bins = [0, 0, 0, 0, 0, 0, 0];
  for (const row of rows) {
    const change = row[4];
    if (change === null) continue;
    const magnitude = Math.abs(change);
    const band = magnitude >= 0.05 ? 3 : magnitude >= 0.02 ? 2 : 1;
    const index = 3 + Math.sign(change) * band;
    bins[index] = (bins[index] ?? 0) + 1;
  }
  return bins;
}
