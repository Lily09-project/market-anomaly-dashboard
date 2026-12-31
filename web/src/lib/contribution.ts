import type { Holding } from "./holdings";
import type { Overview } from "./types";

/** Current market-value weights, common trailing window. Euler variance shares. */
export function contributions(holdings: readonly Holding[], overview: Overview) {
  const window = overview.dates.length;
  if (window < 61 || !holdings.length) return [];
  const items = holdings.flatMap((h) => {
    const series = overview.symbols.find((s) => s.symbol === h.symbol && !s.is_control);
    const c = series?.close.slice(-61);
    if (!c || series?.close.length !== window || c.some((v) => !(v > 0 && Number.isFinite(v)))) return [];
    const returns = c.slice(1).map((v, i) => v / c[i]! - 1);
    const avg = returns.reduce((a, b) => a + b, 0) / 60;
    return [{ symbol: h.symbol, value: h.shares * c[60]!, r: returns.map((x) => x - avg) }];
  });
  if (items.length !== holdings.length) return [];
  const total = items.reduce((s, x) => s + x.value, 0);
  const p = items[0]!.r.map((_, i) => items.reduce((s, x) => s + (x.r[i]! * x.value) / total, 0));
  const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i]!, 0);
  const v = dot(p, p);
  if (v < 1e-20 || !Number.isFinite(v)) return [];
  return items.map((x) => ({
    symbol: x.symbol,
    share: ((x.value / total) * dot(p, x.r)) / v,
    corr: dot(x.r, x.r) > 1e-20 ? dot(p, x.r) / Math.sqrt(v * dot(x.r, x.r)) : null,
  }));
}
