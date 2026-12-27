import { formatSignedPercent } from "./format";
import { isEtf } from "./marketTable";
import type { MarketKind } from "./router";
import type { MarketRow } from "./types";

/** How many tiles still have room for a name: fewer on a phone. The table under the map always lists the larger number. */
export const HEAT_COUNT = 60;
export const HEAT_COUNT_PHONE = 40;

export interface HeatStock { symbol: string; name: string; close: number | null; change: number | null; value: number }

/** The stocks with the largest turnover, and what they add up to within the chosen kind. */
export function heatStocks(rows: readonly MarketRow[], kind: MarketKind | undefined, count: number): { stocks: HeatStock[]; total: number; share: number } {
  const traded = rows.flatMap((r) => (r[5] !== null && r[5] > 0 && (kind === undefined || isEtf(r[0]) === (kind === "etf")) ? [{ symbol: r[0], name: r[1], close: r[2], change: r[4], value: r[5] }] : []));
  const stocks = traded.sort((a, b) => b.value - a.value || a.symbol.localeCompare(b.symbol)).slice(0, count);
  const total = traded.reduce((sum, s) => sum + s.value, 0);
  return { stocks, total, share: total > 0 ? stocks.reduce((sum, s) => sum + s.value, 0) / total : 0 };
}

/** −3…3: the bands of the market page's distribution. A change that is shown as 0.00% is level 0; an unpublished one is null. */
export function heatLevel(change: number | null): number | null {
  if (change === null) return null;
  const shown = Number((change * 100).toFixed(2)), size = Math.abs(shown);
  return size === 0 ? 0 : Math.sign(shown) * (size >= 5 ? 3 : size >= 2 ? 2 : 1);
}

export interface Tile { x: number; y: number; w: number; h: number }

/**
 * A squarified treemap: every tile's area is proportional to its value, and rows are filled while that keeps tiles close
 * to square. Values come largest first; the result is in the units of `width` and `height`.
 */
export function treemap(values: readonly number[], width: number, height: number): Tile[] {
  const total = values.reduce((sum, v) => sum + v, 0);
  if (!(total > 0) || !(width > 0) || !(height > 0)) return values.map(() => ({ x: 0, y: 0, w: 0, h: 0 }));
  const areas = values.map((v) => (v / total) * width * height);
  const tiles: Tile[] = [];
  let x = 0, y = 0, w = width, h = height, start = 0;
  while (start < areas.length) {
    const side = Math.min(w, h);
    let end = start, sum = 0, worst = Infinity;
    while (end < areas.length) {
      const next = sum + areas[end]!;
      // The first area of a row is its largest and the newest its smallest, so these two are the least square.
      const ratio = Math.max((side * side * areas[start]!) / next ** 2, next ** 2 / (side * side * areas[end]!));
      if (ratio > worst) break;
      worst = ratio;
      sum = next;
      end += 1;
    }
    const thick = sum / side;
    let along = 0;
    for (; start < end; start += 1) {
      const length = areas[start]! / thick;
      tiles.push(w >= h ? { x, y: y + along, w: thick, h: length } : { x: x + along, y, w: length, h: thick });
      along += length;
    }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
  }
  return tiles;
}

/** Two pixels of gap around a 24 px target, the smallest that can be hit reliably with a finger. */
const LEAST_SIDE = 26;

/** The tiles for a frame. When a few stocks take most of the turnover, the smallest ones are left to the table rather than drawn too small to press. */
export function heatLayout(rows: readonly MarketRow[], kind: MarketKind | undefined, count: number, width: number, height: number) {
  for (let n = count; ; n -= 1) {
    const result = heatStocks(rows, kind, n);
    const tiles = treemap(result.stocks.map((s) => s.value), width, height);
    if (result.stocks.length <= 1 || tiles.every((t) => t.w >= LEAST_SIDE && t.h >= LEAST_SIDE)) return { ...result, tiles };
    n = result.stocks.length;
  }
}

export interface TileText { name: string; size: number; change: boolean }

/** What fits in a tile: the name as large as the tile allows, else the code, else nothing; `unit` is one rem over 16 px. */
export function tileText(stock: Pick<HeatStock, "symbol" | "name" | "change">, tile: Pick<Tile, "w" | "h">, unit = 1): TileText | null {
  const least = 12 * unit, room = tile.w - 8 * unit;
  // Chinese characters are as wide as the type size; digits and Latin letters a little over half.
  const ems = (text: string) => [...text].reduce((sum, c) => sum + (/[\u0020-\u007e]/.test(c) ? 0.62 : 1), 0);
  const wanted = Math.min(Math.max(Math.sqrt(tile.w * tile.h) / 6, least), 34 * unit);
  for (const name of [stock.name, stock.symbol]) {
    const size = Math.min(wanted, room / ems(name));
    if (size >= least && tile.h >= size * 1.5 + 4 * unit) {
      const small = Math.max(least, size * 0.62);
      return { name, size, change: tile.h >= size * 1.3 + small * 1.4 + 6 * unit && room + 4 * unit >= small * 0.6 * formatSignedPercent(stock.change, 1).length };
    }
  }
  return null;
}
