import { it, expect } from "vitest";
import { contributions } from "./contribution";
import type { Overview } from "./types";
it("identical returns split by value and incomplete baskets are rejected", () => {
  const close = Array.from({ length: 61 }, (_, i) => 100 + (i % 3));
  const holdings = ["a", "b"].map((symbol, i) => ({ symbol, shares: i + 1, cost: 1 }));
  const o = { dates: close.map(String), symbols: holdings.map(({ symbol }) => ({ symbol, close })) } as unknown as Overview;
  expect(contributions(holdings, o)[0]?.share).toBeCloseTo(1 / 3);
  expect(contributions(holdings, o)[1]?.corr).toBeCloseTo(1);
  expect(contributions(holdings, { ...o, symbols: o.symbols.slice(1) })).toEqual([]);
  close.fill(100);
  expect(contributions(holdings, o)).toEqual([]);
});
