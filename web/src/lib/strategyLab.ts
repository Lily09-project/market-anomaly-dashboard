/**
 * Research backtest on one symbol. The position is decided at a close and earns the next day's return,
 * so nothing here can look ahead; averages may use closes before the chosen period, as a trader could.
 */
export type Rule = "cross" | "momentum";

export interface LabSettings {
  rule: Rule;
  /** Short average; unused by the momentum rule. */
  fast: number;
  /** Long average, or the look-back of the momentum rule. */
  slow: number;
  start: string;
  end: string;
  /** Cost of a buy or a sell, as a fraction of the traded value. */
  buyCost: number;
  sellCost: number;
}

export interface Trade { entry: string; exit: string | null; entryPrice: number; exitPrice: number; days: number; net: number }
export interface LabMetrics { total: number; annual: number | null; volatility: number; sharpe: number | null; drawdown: number }
export interface LabResult {
  dates: string[];
  equity: number[];
  hold: number[];
  strategy: LabMetrics;
  benchmark: LabMetrics;
  trades: Trade[];
  exposure: number;
}

function signals(close: readonly number[], { rule, fast, slow }: Pick<LabSettings, "rule" | "fast" | "slow">): number[] {
  if (rule === "momentum") return close.map((price, i) => (i >= slow && price > close[i - slow]! ? 1 : 0));
  const sums = [0];
  for (const price of close) sums.push(sums.at(-1)! + price);
  const mean = (i: number, n: number) => (sums[i + 1]! - sums[i + 1 - n]!) / n;
  // Equal averages differ by rounding noise once taken from running sums, which must not count as a crossing.
  return close.map((price, i) => (i + 1 >= slow && mean(i, fast) - mean(i, slow) > 1e-11 * price ? 1 : 0));
}

function metrics(returns: readonly number[]): LabMetrics {
  let equity = 1, peak = 1, drawdown = 0;
  for (const r of returns) {
    equity *= 1 + r;
    peak = Math.max(peak, equity);
    drawdown = Math.min(drawdown, equity / peak - 1);
  }
  const mean = returns.reduce((sum, r) => sum + r, 0) / returns.length;
  const sd = Math.sqrt(returns.reduce((sum, r) => sum + (r - mean) ** 2, 0) / Math.max(returns.length - 1, 1));
  return {
    total: equity - 1,
    annual: returns.length >= 252 && equity > 0 ? equity ** (252 / returns.length) - 1 : null,
    volatility: sd * Math.sqrt(252),
    sharpe: sd > 1e-12 ? (mean / sd) * Math.sqrt(252) : null,
    drawdown,
  };
}

/** Null when the settings or the period cannot give at least 20 daily returns. */
export function runLab(dates: readonly string[], close: readonly number[], settings: LabSettings): LabResult | null {
  const { rule, fast, slow, start, end, buyCost, sellCost } = settings;
  if (dates.length !== close.length || close.some((p) => !Number.isFinite(p) || p <= 0)) return null;
  if (![fast, slow].every((n) => Number.isInteger(n) && n >= 1) || (rule === "cross" && fast >= slow)) return null;
  if (![buyCost, sellCost].every((c) => Number.isFinite(c) && c >= 0 && c < 1)) return null;
  const first = dates.findIndex((date) => date >= start);
  const last = dates.findLastIndex((date) => date <= end);
  if (first < 0 || last - first < 20) return null;
  const signal = signals(close, settings);
  const net: number[] = [], hold: number[] = [];
  const trades: Trade[] = [];
  let held = 0, days = 0;
  let open: Trade | null = null;
  for (let i = first + 1; i <= last; i += 1) {
    const next = signal[i - 1]!;
    const change = close[i]! / close[i - 1]! - 1;
    if (next > held) open = { entry: dates[i - 1]!, exit: null, entryPrice: close[i - 1]!, exitPrice: close[i - 1]!, days: 0, net: 0 };
    if (next < held && open) {
      trades.push({ ...open, exit: dates[i - 1]!, exitPrice: close[i - 1]!, net: (1 + open.net) * (1 - sellCost) - 1 });
      open = null;
    }
    const earned = next * change - (next > held ? buyCost : next < held ? sellCost : 0);
    net.push(earned);
    hold.push(change);
    if (open) {
      open.days += 1;
      // Compounded like the equity curve, so the trades multiply to its total return.
      open.net = (1 + open.net) * (1 + earned) - 1;
    }
    days += next;
    held = next;
  }
  if (open) trades.push({ ...open, exitPrice: close[last]! });
  const curve = (returns: readonly number[]) => {
    const out = [100];
    for (const r of returns) out.push(out.at(-1)! * (1 + r));
    return out;
  };
  return {
    dates: dates.slice(first, last + 1), equity: curve(net), hold: curve(hold),
    strategy: metrics(net), benchmark: metrics(hold), trades, exposure: days / net.length,
  };
}
