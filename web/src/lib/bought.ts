/** "What if I had bought it then?" Arithmetic on past closes only: no fees, no tax, no cash dividends, and fractions of a share allowed. */
export type Plan = "once" | "monthly";

export const DEFAULT_AMOUNT: Record<Plan, number> = { once: 100_000, monthly: 10_000 };
export const AMOUNT_LIMITS = [1_000, 100_000_000] as const;

export interface Bought {
  dates: string[];
  /** Money put in so far, and what the holding is worth, at each close. */
  invested: number[];
  value: number[];
  buys: number;
  /** value / invested - 1 on the last day. */
  gain: number;
  /** The close at which the holding stood furthest below the money put in; null when it never did. */
  worst: { date: string; gain: number } | null;
  /** Share of the days after the first purchase that closed below the money put in. */
  underwater: number;
}

const usable = (price: number | undefined): price is number => price !== undefined && Number.isFinite(price) && price > 0;

/** Buys at the first close on or after `start`; the monthly plan buys again at the first close of every later month. */
export function runBought(dates: readonly string[], close: readonly number[], start: string, amount: number, plan: Plan): Bought | null {
  if (dates.length !== close.length || !close.every(usable) || !Number.isFinite(amount) || amount <= 0) return null;
  const first = dates.findIndex((date) => date >= start);
  if (first < 0 || first === dates.length - 1) return null;
  const invested: number[] = [], value: number[] = [];
  let shares = 0, paid = 0, buys = 0, below = 0;
  let worst: Bought["worst"] = null;
  for (let i = first; i < dates.length; i += 1) {
    const newMonth = i > first && dates[i]!.slice(0, 7) !== dates[i - 1]!.slice(0, 7);
    if (i === first || (plan === "monthly" && newMonth)) {
      shares += amount / close[i]!;
      paid += amount;
      buys += 1;
    }
    const worth = shares * close[i]!;
    invested.push(paid);
    value.push(worth);
    // Money put in today is worth exactly itself; the rounding of shares × price must not read as a loss.
    const gain = i === first ? 0 : worth / paid - 1;
    if (gain < -1e-9) {
      below += 1;
      if (worst === null || gain < worst.gain) worst = { date: dates[i]!, gain };
    }
  }
  return { dates: dates.slice(first), invested, value, buys, gain: value.at(-1)! / paid - 1, worst, underwater: below / (dates.length - 1 - first) };
}

/** The first trading day on or after the same calendar day some years before the last one. */
export function yearsBack(dates: readonly string[], years: number): string {
  const last = dates.at(-1)!;
  const target = `${Number(last.slice(0, 4)) - years}${last.slice(4)}`;
  return dates.find((date) => date >= target)!;
}

export interface HoldingSpread { days: number; starts: number; won: number; median: number; low: number; high: number }

/** The same stock bought on every past day and held for a fixed number of trading days: how much the result depends on the day. */
export function holdingSpread(close: readonly number[], days: number): HoldingSpread | null {
  if (!Number.isInteger(days) || days < 1 || close.length <= days || !close.every(usable)) return null;
  const gains = close.slice(days).map((price, i) => price / close[i]! - 1).sort((a, b) => a - b);
  const middle = gains.length / 2;
  return {
    days, starts: gains.length, won: gains.filter((g) => g > 0).length / gains.length,
    median: (gains[Math.floor(middle)]! + gains[Math.ceil(middle) - 1]!) / 2, low: gains[0]!, high: gains.at(-1)!,
  };
}

/** Whole dollars below ten thousand, otherwise 萬 with one decimal: "8,500 元", "10 萬元", "21.2 萬元". */
export function formatMoney(value: number): string {
  if (Math.round(value) < 10_000) return `${Math.round(value).toLocaleString("en-US")} 元`;
  const wan = (value / 10_000).toFixed(1).replace(/\.0$/, "");
  return `${Number(wan).toLocaleString("en-US")} 萬元`;
}

export const exactMoney = (value: number) => `${Math.round(value).toLocaleString("en-US")} 元`;

/** "10 萬元變成 21.2 萬元，賺 112.0%". */
export function boughtHeadline({ invested, value, gain }: Bought): string {
  const percent = Math.abs(gain * 100).toFixed(1);
  const outcome = percent === "0.0" ? "幾乎沒賺沒賠" : `${gain > 0 ? "賺" : "賠"} ${percent}%`;
  return `${formatMoney(invested.at(-1)!)}變成 ${formatMoney(value.at(-1)!)}，${outcome}`;
}
