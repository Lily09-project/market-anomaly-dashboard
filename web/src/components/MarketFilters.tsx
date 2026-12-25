import { useId, useState } from "react";
import { describeRange, formatRange, MEASURE_KEYS, MEASURES, parseBound, type MarketRanges, type MeasureKey, type Range } from "../lib/marketFilters";
import "./MarketFilters.css";

const PRESETS: { key: MeasureKey; range: Range }[] = [
  { key: "yield", range: [5, null] },
  { key: "pe", range: [null, 15] },
  { key: "pb", range: [null, 1] },
  { key: "val", range: [10, null] },
  { key: "chg", range: [5, null] },
  { key: "chg", range: [null, -5] },
];

/** Two bounds typed as text, so a half-typed "-" or "1." is kept on screen without being applied. */
function RangeField({ measure, range, onChange }: { measure: MeasureKey; range: Range | undefined; onChange: (range: Range | undefined) => void }) {
  const id = useId();
  const { label, unit } = MEASURES[measure];
  const [text, setText] = useState(() => [String(range?.[0] ?? ""), String(range?.[1] ?? "")]);
  // Adopt a range set elsewhere (a preset, 清除, the address) unless these fields just produced it.
  const outside = formatRange(range);
  const [synced, setSynced] = useState(outside);
  if (outside !== synced) {
    setSynced(outside);
    setText([String(range?.[0] ?? ""), String(range?.[1] ?? "")]);
  }
  const [min, max] = text.map(parseBound);
  const problem = min === undefined || max === undefined ? "請輸入數字，最多兩位小數" : min !== null && max !== null && min > max ? "下限不能大於上限" : null;
  const type = (index: 0 | 1, value: string) => {
    const next = index === 0 ? [value, text[1]!] : [text[0]!, value];
    setText(next);
    const [low, high] = next.map(parseBound);
    if (low === undefined || high === undefined || (low !== null && high !== null && low > high)) return;
    const applied: Range | undefined = low === null && high === null ? undefined : [low, high];
    setSynced(formatRange(applied));
    onChange(applied);
  };
  return (
    <fieldset className="range-field" aria-describedby={problem ? `${id}-problem` : undefined}>
      <legend>{label}（{unit.trim()}）</legend>
      <input className="input" inputMode="decimal" aria-label={`${label}下限`} placeholder="不限" value={text[0]} aria-invalid={problem ? true : undefined} maxLength={10} onChange={(e) => type(0, e.target.value)} />
      <span aria-hidden="true">到</span>
      <input className="input" inputMode="decimal" aria-label={`${label}上限`} placeholder="不限" value={text[1]} aria-invalid={problem ? true : undefined} maxLength={10} onChange={(e) => type(1, e.target.value)} />
      {problem && <p id={`${id}-problem`} className="range-problem" role="alert">{problem}</p>}
    </fieldset>
  );
}

/** Conditions on the published figures: one tap for the usual ones, or any range per measure. All of them must hold. */
export function MarketFilters({ ranges, onChange }: { ranges: MarketRanges; onChange: (ranges: MarketRanges) => void }) {
  const set = (key: MeasureKey, range: Range | undefined) => {
    const next = { ...ranges };
    if (range) next[key] = range;
    else delete next[key];
    onChange(next);
  };
  const isPreset = (key: MeasureKey) => PRESETS.some((p) => p.key === key && formatRange(p.range) === formatRange(ranges[key]));
  const custom = MEASURE_KEYS.filter((key) => ranges[key] && !isPreset(key));
  return (
    <div className="market-filters" role="group" aria-label="數值條件">
      <p className="filters-label" aria-hidden="true">條件</p>
      <div className="filter-chips">
        {PRESETS.map(({ key, range }) => {
          const on = formatRange(ranges[key]) === formatRange(range);
          return (
            <button key={describeRange(key, range)} type="button" className="filter-chip" aria-pressed={on} onClick={() => set(key, on ? undefined : range)}>
              {describeRange(key, range)}
            </button>
          );
        })}
        {custom.map((key) => (
          <button key={key} type="button" className="filter-chip" aria-pressed="true" onClick={() => set(key, undefined)}>{describeRange(key, ranges[key]!)}</button>
        ))}
      </div>
      <details className="filter-custom">
        <summary>自訂範圍</summary>
        <div className="filter-ranges">
          {MEASURE_KEYS.map((key) => <RangeField key={key} measure={key} range={ranges[key]} onChange={(range) => set(key, range)} />)}
        </div>
        <p className="muted small">條件要全部符合才會列出。這只是依公布數字篩選，不是推薦名單。</p>
      </details>
    </div>
  );
}
