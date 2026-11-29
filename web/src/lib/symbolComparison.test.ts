import { expect, it } from "vitest";
import { compareCloses, comparisonMetrics } from "./symbolComparison";

it("aligns valid closes, then normalizes the shared period", () => {
  const rows = compareCloses(["a", "b", "c", "d"], [100, 110, 120, 90], [200, NaN, 240, 240], 2);
  expect(rows).toEqual([{ date: "c", a: 100, b: 100 }, { date: "d", a: 75, b: 100 }]);
  expect(comparisonMetrics(rows!.map((row) => row.a))).toEqual({ total: -0.25, drawdown: -0.25, volatility: null });
  expect(compareCloses(["a", "b"], [100, 0], [100, 100], null)).toBeNull();
  expect(comparisonMetrics([100, 100, 100])).toEqual({ total: 0, drawdown: 0, volatility: 0 });
});

it("with a third series, keeps only dates all three share and normalizes each", () => {
  const rows = compareCloses(["a", "b", "c", "d"], [100, 110, 120, 90], [200, 210, 240, 240], null, [50, NaN, 60, 45]);
  expect(rows).toEqual([
    { date: "a", a: 100, b: 100, c: 100 },
    { date: "c", a: 120, b: 120, c: 120 },
    { date: "d", a: 90, b: 120, c: 90 },
  ]);
  expect(compareCloses(["a", "b"], [100, 110], [100, 100], null, [0, 50])).toBeNull();
});
