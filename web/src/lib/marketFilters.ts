import { formatNumber } from "./format";
import type { MarketRow } from "./types";

export const MEASURE_KEYS = ["yield", "pe", "pb", "val", "chg"] as const;
export type MeasureKey = (typeof MEASURE_KEYS)[number];
/** Lower and upper bound, both inclusive; null leaves that side open. */
export type Range = readonly [min: number | null, max: number | null];
export type MarketRanges = Partial<Record<MeasureKey, Range>>;

/** `scale` turns the stored figure into the unit shown: a fraction into %, TWD into 億. */
export const MEASURES: Record<MeasureKey, { label: string; unit: string; column: 4 | 5 | 6 | 7 | 8; scale: number }> = {
  yield: { label: "殖利率", unit: "%", column: 7, scale: 1 },
  pe: { label: "本益比", unit: " 倍", column: 6, scale: 1 },
  pb: { label: "淨值比", unit: " 倍", column: 8, scale: 1 },
  val: { label: "成交值", unit: " 億", column: 5, scale: 1e-8 },
  chg: { label: "漲跌幅", unit: "%", column: 4, scale: 100 },
};

const NUMBER = /^-?\d{1,6}(\.\d{1,2})?$/;

/** A typed bound: undefined when it is not a number the filter accepts, null when left empty. */
export function parseBound(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  return NUMBER.test(trimmed) ? Number(trimmed) : undefined;
}

/** "5..", "..15" or "10..15"; anything else, or a lower bound above the upper one, is ignored. */
export function parseRange(text: string | null): Range | undefined {
  const parts = text?.split("..");
  if (parts?.length !== 2) return undefined;
  const [min, max] = parts.map(parseBound);
  if (min === undefined || max === undefined || (min === null && max === null)) return undefined;
  return min !== null && max !== null && min > max ? undefined : [min, max];
}

export function formatRange(range: Range | undefined): string | undefined {
  return range && `${range[0] ?? ""}..${range[1] ?? ""}`;
}

export function describeRange(key: MeasureKey, [min, max]: Range): string {
  const { label, unit } = MEASURES[key];
  const space = unit === "%" ? " " : "";
  if (min === null) return `${label} ${max}${unit}${space}以下`;
  if (max === null) return `${label} ${min}${unit}${space}以上`;
  return min === max ? `${label} ${min}${unit}` : `${label} ${min} 到 ${max}${unit}`;
}

const figure = (row: MarketRow, key: MeasureKey): number | null => {
  const { column, scale } = MEASURES[key];
  const value = row[column];
  // Compared as displayed: 4.996% reads 5.00% in the table, so "5% 以上" includes it.
  return value === null ? null : Number(formatNumber(value * scale, 2));
};

const entries = (ranges: MarketRanges | undefined) => MEASURE_KEYS.flatMap((key) => (ranges?.[key] ? [[key, ranges[key]] as const] : []));

/** Whether a row meets every condition; a figure that is not published meets none. */
export function inRanges(row: MarketRow, ranges: MarketRanges | undefined): boolean {
  return entries(ranges).every(([key, [min, max]]) => {
    const value = figure(row, key);
    return value !== null && (min === null || value >= min) && (max === null || value <= max);
  });
}

/** Rows left out only because the exchange publishes no figure for one of the conditions. */
export function countUnpublished(rows: readonly MarketRow[], ranges: MarketRanges | undefined): number {
  const active = entries(ranges);
  return active.length ? rows.filter((row) => active.some(([key]) => figure(row, key) === null)).length : 0;
}
