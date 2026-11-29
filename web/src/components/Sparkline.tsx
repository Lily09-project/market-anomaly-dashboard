import { formatSignedPercent } from "../lib/format";

/** Polyline points for a sparkline, scaled into a width × height box (y grows down). */
export function sparklinePoints(values: readonly number[], width: number, height: number, pad = 1.5): string {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length < 2) return "";
  const lo = Math.min(...finite);
  const hi = Math.max(...finite);
  const span = hi - lo || 1;
  const step = (width - 2 * pad) / (values.length - 1);
  return values
    .map((v, i) => (Number.isFinite(v) ? `${(pad + i * step).toFixed(1)},${(pad + (height - 2 * pad) * (1 - (v - lo) / span)).toFixed(1)}` : null))
    .filter(Boolean)
    .join(" ");
}

/**
 * A tiny trend line for a table cell. Colour follows the period change (red up,
 * green down, the Taiwan convention), and the change is also given as text for
 * screen readers so the colour is never the only signal.
 */
export function Sparkline({ values, label, width = 72, height = 22 }: { values: readonly number[]; label: string; width?: number; height?: number }) {
  const first = values.find((v) => Number.isFinite(v));
  const last = [...values].reverse().find((v) => Number.isFinite(v));
  const change = first !== undefined && last !== undefined && first > 0 ? last / first - 1 : null;
  const sign = change === null ? 0 : Math.sign(Number((change * 100).toFixed(1)));
  const points = sparklinePoints(values, width, height);
  if (!points) return <span className="muted">—</span>;
  return (
    <span className="sparkline" data-sign={sign}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">
        <polyline points={points} />
      </svg>
      <span className="visually-hidden">
        {label} {formatSignedPercent(change, 1)}
      </span>
    </span>
  );
}
