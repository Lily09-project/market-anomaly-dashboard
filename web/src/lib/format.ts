export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const fixed = value.toFixed(digits);
  // A value that rounds to zero never shows a sign ("-0.00").
  return fixed === `-${(0).toFixed(digits)}` ? (0).toFixed(digits) : fixed;
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${formatNumber(value * 100, digits)}%`;
}

export function formatSigned(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const fixed = value.toFixed(digits);
  const zero = (0).toFixed(digits);
  // A value that rounds to zero carries no sign in either direction.
  if (fixed === zero || fixed === `-${zero}`) return zero;
  return value > 0 ? `+${fixed}` : fixed;
}

export function formatSignedPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${formatSigned(value * 100, digits)}%`;
}

/** A signed whole count with thousands separators, e.g. "+1,234" / "-28,213" / "0". */
export function formatSignedCount(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const rounded = Math.round(value);
  if (rounded === 0) return "0";
  const grouped = Math.abs(rounded).toLocaleString("en-US");
  return rounded > 0 ? `+${grouped}` : `-${grouped}`;
}
