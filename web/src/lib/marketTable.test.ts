import { expect, it } from "vitest";
import { moveCounts, turnoverBands } from "./marketTable";
import type { MarketRow } from "./types";

function row(change: number | null): MarketRow {
  return ["A", "A", null, null, change, null, null, null, null, null, null];
}

it("counts flat quotes separately from missing values", () => {
  expect(moveCounts([row(null), row(0)])).toEqual([0, 0, 0, 1, 0, 0, 0]);
});

it("assigns both signs of exact 2% and 5% moves to the outer band", () => {
  const changes = [-0.05, -0.02, -0.019, 0.019, 0.02, 0.05, 0.10];
  expect(moveCounts(changes.map(row))).toEqual([1, 1, 1, 0, 1, 1, 2]);
});

it("bands turnover with exact bounds going up, and keeps every known value", () => {
  const values = [0, 9_999_999, 1e7, 1e8, 1e9, 1e10, 5e10, null];
  const rows = values.map((value): MarketRow => ["A", "A", null, null, null, value, null, null, null, null, null]);
  const bands = turnoverBands(rows);
  expect(bands.map((band) => band.count)).toEqual([2, 1, 1, 1, 2]);
  expect(bands.reduce((total, band) => total + band.value, 0)).toBe(values.reduce<number>((total, value) => total + (value ?? 0), 0));
});
