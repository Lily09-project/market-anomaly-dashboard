import type { Fold } from "./types";

type TradeCost = number | { buy: number; sell: number };

/** Same-date sample, zero risk-free rate and zero target daily return. */
export function relativeRisk(series: readonly number[], market: readonly number[]) {
  if (series.length < 2 || series.length !== market.length || !series.every(Number.isFinite) || !market.every(Number.isFinite)) return null;
  const n = series.length;
  const mean = series.reduce((sum, r) => sum + r, 0) / n;
  const base = market.reduce((sum, r) => sum + r, 0) / n;
  let covariance = 0, variance = 0, downside = 0, equity = 1, high = 1, drawdown = 0, duration = 0, longest = 0;
  for (const [i, value] of series.entries()) {
    covariance += (value - mean) * (market[i]! - base);
    variance += (market[i]! - base) ** 2;
    downside += Math.min(0, value) ** 2;
    equity *= 1 + value;
    high = Math.max(high, equity);
    drawdown = Math.max(drawdown, 1 - equity / high);
    duration = equity < high ? duration + 1 : 0;
    longest = Math.max(longest, duration);
  }
  const beta = variance > Number.EPSILON * n ? covariance / variance : null;
  const annual = n >= 252 && equity > 0 ? equity ** (252 / n) - 1 : null;
  return {
    beta, annualAlpha: beta === null ? null : 252 * (mean - beta * base),
    sortino: downside > 0 ? mean * Math.sqrt(252 * n / downside) : null,
    calmar: annual !== null && drawdown > 0 ? annual / drawdown : null,
    longest,
  };
}

/** Historical daily losses, worst ceil(5% * n) observations. Negative means a gain. */
export function dailyTail(returns: readonly number[]) {
  if (returns.length < 20 || !returns.every(Number.isFinite)) return null;
  const count = Math.ceil(returns.length / 20);
  const worst = [...returns].sort((a, b) => a - b).slice(0, count);
  return {
    observations: returns.length,
    count,
    var95: -worst[count - 1]!,
    expectedShortfall: -worst.reduce((total, r) => total + r, 0) / count,
    worstLoss: -worst[0]!,
  };
}

export function walkForwardCostScenarios(
  dates: readonly string[], prices: readonly number[], folds: readonly Fold[], costs: readonly TradeCost[],
) {
  if (dates.length !== prices.length || !folds.length || prices.some(p => !Number.isFinite(p) || p <= 0)) return null;
  if (costs.flatMap(c => typeof c === "number" ? [c] : [c.buy, c.sell]).some(v => !Number.isFinite(v) || v < 0 || v > 1)) return null;
  const byDate = new Map(dates.map((date, i) => [date, i]));
  if (byDate.size !== dates.length || dates.some((date, i) => i > 0 && date < dates[i - 1]!)) return null;
  const sums = [0];
  for (const price of prices) sums.push(sums.at(-1)! + price);
  const average = (i: number, n: number) => (sums[i + 1]! - sums[i + 1 - n]!) / n;
  const benchmark: number[] = [];
  const gross: number[] = [];
  const changes: number[] = [];
  const holdings: number[] = [];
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
      changes.push(next - holding);
      holdings.push(next);
      holding = next;
    }
    previousEnd = last;
    foldEnds.push(gross.length);
  }
  const metrics = (returns: readonly number[], trades: number, exposure: number) => {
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
    return { total: equity - 1, drawdown, sharpe: sd > 0 ? mean / sd * Math.sqrt(252) : 0, trades, exposure };
  };
  const costPerTrade = (change: number, cost: TradeCost) =>
    Math.abs(change) * (typeof cost === "number" ? cost : change > 0 ? cost.buy : cost.sell);
  const nets = costs.map((cost) => gross.map((r, i) => r - costPerTrade(changes[i]!, cost)));
  const trades = changes.reduce((sum, change) => sum + Math.abs(change), 0);
  const exposure = holdings.reduce((sum, value) => sum + value, 0) / holdings.length;
  return {
    risks: [...nets, benchmark].map(series => relativeRisk(series, benchmark)),
    tails: [...nets, benchmark].map(dailyTail),
    scenarios: nets.map((net) => metrics(net, trades, exposure)),
    benchmark: metrics(benchmark, 1, 1),
    folds: foldEnds.map((end, index) => {
      const start = foldEnds[index - 1] ?? 0;
      return {
        benchmark: metrics(benchmark.slice(start, end), 0, 1),
        scenarios: nets.map((net) => metrics(
          net.slice(start, end),
          changes.slice(start, end).reduce((sum, change) => sum + Math.abs(change), 0),
          holdings.slice(start, end).reduce((sum, value) => sum + value, 0) / (end - start),
        )),
      };
    }),
  };
}
