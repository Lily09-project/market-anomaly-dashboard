/** Hash routes keep every view shareable on a static host. */
import { AMOUNT_LIMITS, type Plan } from "./bought";
import { formatRange, MEASURE_KEYS, parseRange, type MarketRanges } from "./marketFilters";

export type Period = "all" | "3y" | "1y";
export const PERIOD_DAYS: Record<Period, number | null> = { all: null, "3y": 756, "1y": 252 };

export type Route =
  | { name: "home" }
  | { name: "stock"; symbol?: string; period?: Period }
  | { name: "regimes"; symbol?: string }
  | { name: "events"; symbol?: string; date?: string }
  | { name: "backtest"; symbol?: string; cell?: number }
  | { name: "stress"; symbol?: string; horizon?: number; block?: number; paths?: number }
  | { name: "risk"; symbol?: string; against?: string; window?: number }
  | { name: "lab"; symbol?: string; rule?: "momentum"; fast?: number; slow?: number; start?: string; end?: string; fee?: number; tax?: number }
  | { name: "bought"; symbol?: string; plan?: Exclude<Plan, "once">; start?: string; amount?: number }
  | { name: "market"; q?: string; sort?: MarketSort; desc?: boolean; kind?: MarketKind; ranges?: MarketRanges }
  | { name: "heatmap"; kind?: MarketKind }
  | { name: "compare"; symbol?: string; against?: string; also?: string; period?: Period; date?: string }
  | { name: "forecast"; market?: "us"; symbol?: string }
  | { name: "watch" }
  | { name: "holdings" }
  | { name: "snapshot" }
  | { name: "data" }
  | { name: "not-found"; path: string };

export const MARKET_SORTS = ["code", "change_pct", "value_twd", "pe", "dividend_yield_pct", "pb", "margin_change"] as const;
export type MarketSort = (typeof MARKET_SORTS)[number];
export type MarketKind = "stock" | "etf";

export const STRESS_LIMITS = {
  horizon: [5, 250],
  block: [1, 60],
  paths: [100, 20000],
} as const;

export const RISK_WINDOWS = [20, 60, 120, 250] as const;
export const LAB_LIMITS = { fast: [1, 249], slow: [2, 250], fee: [0, 100], tax: [0, 100] } as const;

function intParam(params: URLSearchParams, key: string): number | undefined {
  const raw = params.get(key);
  if (raw === null || !/^\d+$/.test(raw)) return undefined;
  return Number(raw);
}

function bounded(value: number | undefined, [lo, hi]: readonly [number, number]): number | undefined {
  return value !== undefined && value >= lo && value <= hi ? value : undefined;
}

function dateParam(params: URLSearchParams, key: string): string | undefined {
  const text = params.get(key) ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : undefined;
}

function periodParam(params: URLSearchParams): Period | undefined {
  const period = params.get("period");
  return period === "all" || period === "3y" || period === "1y" ? period : undefined;
}

export function parseRoute(hash: string): Route {
  const raw = hash.replace(/^#/, "") || "/";
  const [path = "/", query = ""] = raw.split("?");
  const params = new URLSearchParams(query);
  const head = path.split("/").filter(Boolean)[0];
  const symbol = params.get("symbol") ?? undefined;
  switch (head) {
    case undefined:
      // Links shared before the symbol had its own page carried it on the home address.
      return symbol === undefined ? { name: "home" } : { name: "stock", symbol, period: periodParam(params) ?? "all" };
    case "stock":
      return { name: "stock", symbol, period: periodParam(params) };
    case "regimes":
      return { name: "regimes", symbol };
    case "events":
      return { name: "events", symbol, date: dateParam(params, "date") };
    case "backtest":
      return { name: "backtest", symbol, cell: intParam(params, "cell") };
    case "stress":
      return {
        name: "stress",
        symbol,
        horizon: bounded(intParam(params, "horizon"), STRESS_LIMITS.horizon),
        block: bounded(intParam(params, "block"), STRESS_LIMITS.block),
        paths: bounded(intParam(params, "paths"), STRESS_LIMITS.paths),
      };
    case "risk": {
      const window = intParam(params, "window");
      return { name: "risk", symbol, against: params.get("against") || undefined, window: (RISK_WINDOWS as readonly (number | undefined)[]).includes(window) ? window : undefined };
    }
    case "lab": {
      const limited = (key: keyof typeof LAB_LIMITS) => bounded(intParam(params, key), LAB_LIMITS[key]);
      return {
        name: "lab", symbol, rule: params.get("rule") === "momentum" ? "momentum" : undefined,
        fast: limited("fast"), slow: limited("slow"), start: dateParam(params, "start"), end: dateParam(params, "end"), fee: limited("fee"), tax: limited("tax"),
      };
    }
    case "bought":
      return {
        name: "bought", symbol, plan: params.get("plan") === "monthly" ? "monthly" : undefined,
        start: dateParam(params, "start"), amount: bounded(intParam(params, "amount"), AMOUNT_LIMITS),
      };
    case "market": {
      const sort = params.get("sort");
      const kind = params.get("kind");
      const q = params.get("q")?.trim().slice(0, 40);
      const ranges: MarketRanges = {};
      for (const key of MEASURE_KEYS) {
        const range = parseRange(params.get(key));
        if (range) ranges[key] = range;
      }
      return {
        name: "market",
        q: q || undefined,
        sort: (MARKET_SORTS as readonly string[]).includes(sort ?? "") ? (sort as MarketSort) : undefined,
        desc: params.get("desc") === "1" ? true : undefined,
        kind: kind === "stock" || kind === "etf" ? kind : undefined,
        ranges: Object.keys(ranges).length ? ranges : undefined,
      };
    }
    case "heatmap": {
      const kind = params.get("kind");
      return { name: "heatmap", kind: kind === "stock" || kind === "etf" ? kind : undefined };
    }
    case "compare":
      return { name: "compare", symbol, date: dateParam(params, "date"), against: params.get("against") ?? undefined, also: params.get("also") || undefined, period: periodParam(params) };
    case "watch":
      return { name: "watch" };
    case "holdings":
      return { name: "holdings" };
    case "snapshot":
      return { name: "snapshot" };
    case "forecast":
      return { name: "forecast", market: params.get("market") === "us" ? "us" : undefined, symbol };
    case "data":
      return { name: "data" };
    default:
      return { name: "not-found", path };
  }
}

export function routeToHash(route: Route): string {
  const query = (entries: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(entries)) if (value !== undefined && value !== "") params.set(key, String(value));
    const text = params.toString();
    return text ? `?${text}` : "";
  };
  switch (route.name) {
    case "home":
      return "#/";
    case "stock":
      return `#/stock${query({ symbol: route.symbol, period: route.period })}`;
    case "regimes":
      return `#/regimes${query({ symbol: route.symbol })}`;
    case "events":
      return `#/events${query({ symbol: route.symbol, date: route.date })}`;
    case "backtest":
      return `#/backtest${query({ symbol: route.symbol, cell: route.cell })}`;
    case "stress":
      return `#/stress${query({ symbol: route.symbol, horizon: route.horizon, block: route.block, paths: route.paths })}`;
    case "risk":
      return `#/risk${query({ symbol: route.symbol, against: route.against, window: route.window })}`;
    case "lab":
      return `#/lab${query({ symbol: route.symbol, rule: route.rule, fast: route.fast, slow: route.slow, start: route.start, end: route.end, fee: route.fee, tax: route.tax })}`;
    case "bought":
      return `#/bought${query({ symbol: route.symbol, plan: route.plan, start: route.start, amount: route.amount })}`;
    case "market":
      return `#/market${query({ q: route.q, sort: route.sort, desc: route.desc ? 1 : undefined, kind: route.kind, ...Object.fromEntries(MEASURE_KEYS.map((key) => [key, formatRange(route.ranges?.[key])])) })}`;
    case "heatmap":
      return `#/heatmap${query({ kind: route.kind })}`;
    case "compare":
      return `#/compare${query({ symbol: route.symbol, against: route.against, also: route.also, period: route.period, date: route.date })}`;
    case "watch":
      return "#/watch";
    case "holdings":
      return "#/holdings";
    case "snapshot":
      return "#/snapshot";
    case "forecast":
      return `#/forecast${query({ market: route.market, symbol: route.symbol })}`;
    case "data":
      return "#/data";
    case "not-found":
      return `#${route.path}`;
  }
}
