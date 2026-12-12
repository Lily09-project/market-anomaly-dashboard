import type { Fold } from "./types";

export function walkForwardCostScenarios(
  dates: readonly string[], prices: readonly number[], folds: readonly Fold[], costs: readonly number[],
  exitTaxes: readonly number[] = [],
) {
  if (dates.length !== prices.length || !folds.length || prices.some(p => !Number.isFinite(p) || p <= 0)) return null;
  if ([...costs, ...exitTaxes].some(v => !Number.isFinite(v) || v < 0 || v > 1)) return null;
  const byDate = new Map(dates.map((date, i) => [date, i]));
  const sums = [0];
  for (const price of prices) sums.push(sums.at(-1)! + price);
  const average = (i: number, n: number) => (sums[i + 1]! - sums[i + 1 - n]!) / n;
  const benchmark: number[] = [];
  const gross: number[] = [];
  const changes: number[] = [];
  const sales: number[] = [];
  const foldEnds: number[] = [];
  let holding = 0;
  let previousEnd: number | undefined;
  for (const fold of folds) {
    const first = byDate.get(fold.test_start);
    const last = byDate.get(fold.test_end);
    if (first === undefined || last === undefined || first < 1 || last < first || (previousEnd !== undefined && first !== previousEnd + 1)) return null;
    const [fast, slow] = fold.params;
    if (!Number.isInteger(fast) || !Number.isInteger(slow) || fast < 1 || fast >= slow) return null;
    for (let i = first; i <= last; i++) {
      const next = i >= slow && average(i - 1, fast) > average(i - 1, slow) ? 1 : 0;
      const dailyReturn = (prices[i]! - prices[i - 1]!) / prices[i - 1]!;
      benchmark.push(dailyReturn);
      gross.push(next * dailyReturn);
      changes.push(Math.abs(next - holding));
      sales.push(Math.max(holding - next, 0));
      holding = next;
    }
    previousEnd = last;
    foldEnds.push(gross.length);
  }
  const metrics = (returns: readonly number[], trades: number) => {
    let equity = 1;
    let peak = 1;
    let drawdown = 0;
    for (const r of returns) {
      equity *= 1 + r;
      peak = Math.max(peak, equity);
      drawdown = Math.max(drawdown, 1 - equity / peak);
    }
    const mean = returns.reduce((sum, r) => sum + r, 0) / returns.length;
    const sd = returns.length > 1 ? Math.sqrt(returns.reduce((sum, r) => sum + (r - mean) ** 2, 0) / (returns.length - 1)) : 0;
    return { total: equity - 1, drawdown, sharpe: sd > 0 ? mean / sd * Math.sqrt(252) : 0, trades };
  };
  const trades = changes.reduce((sum, change) => sum + change, 0);
  const nets = costs.map((cost, scenario) => gross.map((r, i) =>
    r - changes[i]! * cost - sales[i]! * (exitTaxes[scenario] ?? 0)));
  return {
    scenarios: nets.map(net => metrics(net, trades)),
    benchmark: metrics(benchmark, 1),
    folds: foldEnds.map((end, index) => {
      const start = foldEnds[index - 1] ?? 0;
      return {
        benchmark: metrics(benchmark.slice(start, end), 0),
        scenarios: nets.map(net => metrics(
          net.slice(start, end),
          changes.slice(start, end).reduce((sum, change) => sum + change, 0),
        )),
      };
    }),
  };
}
