/** Trailing risk measures. Each value uses only the days up to and including its own date. */
const YEAR = 252;

export function simpleReturns(close: readonly number[]): number[] {
  return close.slice(1).map((price, i) => price / close[i]! - 1);
}

export interface Relative { correlation: number | null; beta: number | null; volatility: number | null }

/** Volatility, and correlation and beta against a benchmark, over the trailing window; null until it is full. */
export function rollingRelative(asset: readonly number[], benchmark: readonly number[], window: number): Relative[] {
  if (asset.length !== benchmark.length || !Number.isInteger(window) || window < 2) throw new Error("rolling window needs two aligned series");
  return asset.map((_, end) => {
    if (end + 1 < window) return { correlation: null, beta: null, volatility: null };
    let ma = 0, mb = 0;
    for (let i = end - window + 1; i <= end; i += 1) { ma += asset[i]!; mb += benchmark[i]!; }
    ma /= window; mb /= window;
    let aa = 0, bb = 0, ab = 0;
    for (let i = end - window + 1; i <= end; i += 1) {
      const da = asset[i]! - ma, db = benchmark[i]! - mb;
      aa += da * da; bb += db * db; ab += da * db;
    }
    // Halted or constant prices leave only rounding noise, which must not pass for a variance.
    const flat = Number.EPSILON * window;
    return {
      volatility: Math.sqrt((aa / (window - 1)) * YEAR),
      beta: bb > flat ? ab / bb : null,
      correlation: aa > flat && bb > flat ? Math.max(-1, Math.min(1, ab / Math.sqrt(aa * bb))) : null,
    };
  });
}

export interface Episode { peak: number; trough: number; recovery: number | null; depth: number; toTrough: number; toRecovery: number | null }

/** Every fall from a high until that high is reached again, deepest first; indexes point into `close`. */
export function drawdownEpisodes(close: readonly number[]): Episode[] {
  const episodes: Episode[] = [];
  let peak = 0;
  let trough = 0;
  const end = (recovery: number | null) => {
    if (trough > peak) episodes.push({
      peak, trough, recovery, depth: close[trough]! / close[peak]! - 1,
      toTrough: trough - peak, toRecovery: recovery === null ? null : recovery - trough,
    });
  };
  for (let i = 1; i < close.length; i += 1) {
    if (close[i]! >= close[peak]!) {
      end(i);
      peak = i;
      trough = i;
    } else if (trough === peak || close[i]! < close[trough]!) trough = i;
  }
  end(null);
  return episodes.sort((a, b) => a.depth - b.depth || a.peak - b.peak);
}

export interface StateStats { state: number; days: number; mean: number; volatility: number | null; sharpe: number | null; worst: number; positive: number }

/** Daily results grouped by market state. Days of one state are not contiguous, so no path measure is given. */
export function performanceByState(returns: readonly number[], states: readonly number[], count: number): StateStats[] {
  return Array.from({ length: count }, (_, state) => {
    const values = returns.filter((_r, i) => states[i] === state);
    const n = values.length;
    const mean = n ? values.reduce((sum, r) => sum + r, 0) / n : 0;
    const variance = n > 1 ? values.reduce((sum, r) => sum + (r - mean) ** 2, 0) / (n - 1) : null;
    const volatility = variance === null ? null : Math.sqrt(variance * YEAR);
    return {
      state, days: n, mean: mean * YEAR, volatility,
      sharpe: volatility !== null && volatility > 1e-9 ? (mean * YEAR) / volatility : null,
      worst: n ? Math.min(...values) : 0,
      positive: n ? values.filter((r) => r > 0).length / n : 0,
    };
  });
}

/** The worst stretches of `length` trading days that do not overlap, worst first; end is inclusive. */
export function worstWindows(close: readonly number[], length: number, count: number): { start: number; end: number; change: number }[] {
  const all = close.slice(length).map((price, start) => ({ start, end: start + length, change: price / close[start]! - 1 }));
  all.sort((a, b) => a.change - b.change || a.start - b.start);
  const chosen: typeof all = [];
  for (const item of all) {
    if (chosen.length === count || item.change >= 0) break;
    if (chosen.every((other) => item.end <= other.start || item.start >= other.end)) chosen.push(item);
  }
  return chosen;
}

/** Share of the pool closing above its own trailing average, per day. */
export function poolBreadth(closes: readonly (readonly number[])[], window: number): (number | null)[] {
  const length = Math.max(0, ...closes.map((c) => c.length));
  const above = new Array<number>(length).fill(0);
  for (const close of closes) {
    let sum = 0;
    for (let i = 0; i < close.length; i += 1) {
      sum += close[i]!;
      if (i >= window) sum -= close[i - window]!;
      if (i + 1 >= window && close[i]! > sum / window + 1e-9) above[i]! += 1;
    }
  }
  return above.map((n, i) => (i + 1 < window || !closes.length ? null : n / closes.length));
}
