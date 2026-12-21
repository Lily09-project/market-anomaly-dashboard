import { expect, it } from "vitest";
import { moveCounts } from "./marketTable";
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
