const usable = (value: number | undefined): value is number => value !== undefined && Number.isFinite(value) && value > 0;

/**
 * Positive closes on shared trading dates, normalized to the first shared close.
 * With a third series, a date is shared only when all three have a close.
 */
export function compareCloses(dates: readonly string[], a: readonly number[], b: readonly number[], lastDays: number | null, c?: readonly number[]) {
  const shared = dates.flatMap((date, i) => {
    const left = a[i];
    const right = b[i];
    const third = c?.[i];
    if (!usable(left) || !usable(right) || (c && !usable(third))) return [];
    return [{ date, left, right, third }];
  });
  const rows = lastDays === null ? shared : shared.slice(-lastDays);
  const first = rows[0];
  if (!first || rows.length < 2) return null;
  return rows.map(({ date, left, right, third }) => ({
    date,
    a: 100 * left / first.left,
    b: 100 * right / first.right,
    ...(c && third !== undefined && first.third !== undefined ? { c: 100 * third / first.third } : {}),
  }));
}

export function comparisonMetrics(index: readonly number[]) {
  let peak = index[0]!;
  let drawdown = 0;
  const changes = index.slice(1).map((value, i) => value / index[i]! - 1);
  for (const value of index) {
    peak = Math.max(peak, value);
    drawdown = Math.min(drawdown, value / peak - 1);
  }
  const mean = changes.reduce((sum, value) => sum + value, 0) / changes.length;
  const variance = changes.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (changes.length - 1);
  return { total: index.at(-1)! / index[0]! - 1, drawdown, volatility: changes.length > 1 ? Math.sqrt(252 * variance) : null };
}
