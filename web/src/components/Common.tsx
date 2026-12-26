import { useState } from "react";
import type { Overview } from "../lib/types";

export const DEFAULT_SYMBOL = "0050";

/** Resolve the route's symbol against the data, falling back to the default. */
export function pickSymbol(overview: Overview, symbol: string | undefined): string {
  return overview.symbols.some((s) => s.symbol === symbol) ? (symbol as string) : (overview.symbols.find((s) => s.symbol === DEFAULT_SYMBOL)?.symbol ?? overview.symbols[0]?.symbol ?? DEFAULT_SYMBOL);
}

export function StateChip({ state, labels }: { state: number; labels: string[] }) {
  return (
    <span className="state-chip" data-state={state}>
      {labels[state] ?? `狀態 ${state}`}
    </span>
  );
}

/** Keeps what is being typed until the field is left; only a complete, allowed number is passed on. */
export function NumberField({ label, value, limits: [min, max], onChange }: { label: string; value: number; limits: readonly [number, number]; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="field">{label}
      <input className="input" type="number" inputMode="numeric" min={min} max={max} step={1} value={draft ?? String(value)}
        onChange={(e) => { setDraft(e.target.value); const n = e.target.valueAsNumber; if (Number.isInteger(n) && n >= min && n <= max) onChange(n); }}
        onBlur={() => setDraft(null)} />
    </label>
  );
}
