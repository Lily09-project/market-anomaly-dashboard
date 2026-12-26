import { formatPercent } from "./format";
import { drawdowns } from "./market";
import { isEtf } from "./marketTable";
import type { Period } from "./router";
import type { MarketEvent, MarketRow } from "./types";

export const DEFAULT_PERIOD: Period = "1y";

const PERIOD_NAMES: Record<Period, string> = { "1y": "近 1 年", "3y": "近 3 年", all: "整段期間" };

/** The page's conclusion: the move over the period, and how far the latest close is from the period's high. */
export function stockHeadline(close: readonly number[], period: Period): string {
  const first = close[0], last = close.at(-1);
  if (first === undefined || last === undefined || close.length < 2) return "資料不足，還算不出漲跌";
  const change = last / first - 1;
  const size = formatPercent(Math.abs(change));
  const move = Number((change * 100).toFixed(1)) === 0 ? "價格持平" : `${change > 0 ? "上漲" : "下跌"} ${size}`;
  const fall = -drawdowns(close).at(-1)!;
  const high = Number((fall * 100).toFixed(1)) === 0 ? "收在這段期間的最高點" : `比期間高點低 ${formatPercent(fall)}`;
  return `${PERIOD_NAMES[period]}${move}，${high}`;
}

/** Share of the other values that are strictly lower, or null when there is nothing to compare with. */
export function shareBelow(values: readonly number[], value: number): number | null {
  return values.length > 1 ? values.filter((v) => v < value).length / (values.length - 1) : null;
}

/** The share in words; rounding never claims "100%" or "0%" for a stock that is not at the end. */
export function standingText(below: number): string {
  if (below === 1) return "所有股票中最高";
  if (below === 0) return "沒有更低的股票";
  return `高於 ${Math.min(Math.max(Math.round(below * 100), 1), 99)}% 的股票`;
}

export interface Standing { key: "pe" | "yield" | "pb" | "value"; label: string; value: number | null; median: number | null; below: number | null; count: number }

const MEASURES = [["pe", "本益比", 6], ["yield", "殖利率", 7], ["pb", "淨值比", 8], ["value", "成交值", 5]] as const;

/** Where one stock stands among all listed stocks. ETFs carry no valuation figures, so they are left out on both sides. */
export function marketStanding(rows: readonly MarketRow[], code: string): Standing[] | null {
  const row = rows.find((r) => r[0] === code);
  if (!row || isEtf(code)) return null;
  const stocks = rows.filter((r) => !isEtf(r[0]));
  return MEASURES.map(([key, label, column]) => {
    const values = stocks.map((r) => r[column]).filter((v): v is number => v !== null).sort((a, b) => a - b);
    const value = row[column];
    const middle = values.length / 2;
    return {
      key, label, value, count: values.length,
      median: values.length ? (values[Math.floor(middle)]! + values[Math.ceil(middle) - 1]!) / 2 : null,
      below: value === null ? null : shareBelow(values, value),
    };
  });
}

/** The latest day flagged as an outlier; the export lists events by date, but the order is not relied on. */
export function latestEvent(events: readonly MarketEvent[]): MarketEvent | null {
  return events.reduce<MarketEvent | null>((late, e) => (late === null || e.date > late.date ? e : late), null);
}

/** One share became more (a split) or fewer (a capital reduction or merger of shares); the prices before it were restated either way. */
export function splitText({ effective_date, new_units_per_old: units }: { effective_date: string; new_units_per_old: number }): string {
  return `${effective_date} 以前的價格已依官方公告還原：${units >= 1 ? `1 股分割成 ${units} 股` : `1 股換成 ${Number(units.toFixed(4))} 股`}。`;
}
