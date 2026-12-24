import { describe, expect, it } from "vitest";
import { relativeRisk, dailyTail, walkForwardCostScenarios } from "./transactionCosts";

describe("walk-forward cost scenarios", () => {
  it("charges the initial entry and a switch across folds without changing buy and hold", () => {
    const dates = ["1", "2", "3", "4", "5"];
    const prices = [90, 100, 110, 95, 105];
    const folds = [
      { train_start: "1", test_start: "3", test_end: "4", params: [1, 2] as [number, number], train_sharpe: 0, test_sharpe: 0 },
      { train_start: "2", test_start: "5", test_end: "5", params: [1, 3] as [number, number], train_sharpe: 0, test_sharpe: 0 },
    ];
    const result = walkForwardCostScenarios(dates, prices, folds, [0, 0.01, { buy: 0.002, sell: 0.012 }])!;
    expect(result.scenarios[0]!.trades).toBe(2);
    expect(result.scenarios[0]!.total).toBeCloseTo(0.95 - 1);
    expect(result.scenarios[1]!.total).toBeCloseTo(1.09 * (95 / 110) * 0.99 - 1);
    expect(result.scenarios[2]!.total).toBeCloseTo(1.098 * (95 / 110) * 0.988 - 1);
    expect(result.scenarios[2]!.exposure).toBeCloseTo(2 / 3);
    expect(result.benchmark.total).toBeCloseTo(105 / 100 - 1);
    expect(walkForwardCostScenarios(dates, prices, [{ ...folds[0]!, test_start: "missing" }], [0])).toBeNull();
  });
});

it("taxes only the sell side and carries the holding across folds", () => {
  const folds = ["3", "4"].map(day => ({train_start:"1", test_start:day, test_end:day,
    params:[1,2] as [number, number], train_sharpe:0, test_sharpe:0}));
  const result = walkForwardCostScenarios(["1","2","3","4"], [90,100,95,105], folds, [0, { buy: 0, sell: .01 }])!;
  expect(result.folds[0]!.scenarios[1]!.total).toBeCloseTo(-.05);
  expect(result.folds[1]!.scenarios[1]!.total).toBeCloseTo(-.01);
  expect(result.scenarios[1]!.total).toBeCloseTo(.95 * .99 - 1);
});

it("reports the discrete worst 5% of net returns without changing the time series", () => {
  const series = [...Array<number>(19).fill(0), -0.08, -0.02];
  expect(dailyTail(series)).toEqual({ observations: 21, count: 2, var95: 0.02, expectedShortfall: 0.05, worstLoss: 0.08 });
  expect(series[0]).toBe(0);
  expect(dailyTail(series.slice(1))?.count).toBe(1);
  expect(dailyTail(series.slice(2))).toBeNull();
  expect(dailyTail([...series, NaN])).toBeNull();
});

it("rejects duplicate or reversed trading dates", () => {
  const fold = { train_start: "1", test_start: "2", test_end: "3", params: [1, 2] as [number, number], train_sharpe: 0, test_sharpe: 0 };
  for (const dates of [["1", "2", "2", "3"], ["1", "2", "3", "1"]]) {
    expect(walkForwardCostScenarios(dates, [1, 2, 3, 4], [fold], [0])).toBeNull();
  }
});

it("measures benchmark sensitivity, downside and unrecovered underwater days", () => {
  const risk = relativeRisk([0.021, -0.019, 0.001], [0.01, -0.01, 0])!;
  expect(risk.beta).toBeCloseTo(2);
  expect(risk.annualAlpha).toBeCloseTo(0.252);
  expect(risk.sortino).toBeCloseTo(0.001 * Math.sqrt(756) / 0.019);
  expect(risk.longest).toBe(2);
  expect(risk.calmar).toBeNull();
  expect(relativeRisk([1], [])).toBeNull();
  expect(relativeRisk([0, 0], [0, 0])).toEqual({ beta: null, annualAlpha: null, sortino: null, calmar: null, longest: 0 });
  const year = [-0.1, 0.2, ...Array<number>(250).fill(0)];
  expect(relativeRisk(year, year)?.calmar).toBeCloseTo(0.8);
});
