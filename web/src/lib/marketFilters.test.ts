import { describe, expect, it } from "vitest";
import { countUnpublished, describeRange, formatRange, inRanges, parseBound, parseRange } from "./marketFilters";
import { selectMarketRows } from "./marketTable";
import { parseRoute, routeToHash } from "./router";
import type { MarketRow } from "./types";

const row = (code: string, change: number | null, value: number | null, pe: number | null, dividend: number | null, pb: number | null): MarketRow => [code, `n${code}`, 10, 0, change, value, pe, dividend, pb, null, null];
const ROWS = [
  row("1101", 0.051, 2e9, 14, 5, 0.9),
  row("2330", -0.02, 9e10, 30, 1.2, 8),
  row("2603", 0.0499, 5e9, 6, 12, 1),
  row("0050", 0.01, 8e9, null, null, null),
  row("9999", -0.06, 1e6, null, 0, 2),
];
const codes = (ranges: Parameters<typeof selectMarketRows>[1]["ranges"]) => selectMarketRows(ROWS, { ranges }).map((r) => r[0]);

describe("range parameters", () => {
  it("round-trips open and closed ranges, decimals and negatives", () => {
    for (const text of ["5..", "..15", "10..15", "-5..-0.5", "..-5"]) expect(formatRange(parseRange(text))).toBe(text);
  });
  it("ignores anything that is not a usable range", () => {
    for (const text of [null, "", "..", "5", "a..b", "5..1", "1..2..3", "1e9..", "5.123..", "0x10.."]) expect(parseRange(text), String(text)).toBeUndefined();
  });
  it("tells an empty bound from an invalid one", () => {
    expect(parseBound(" ")).toBeNull();
    expect(parseBound("abc")).toBeUndefined();
    expect(parseBound("-3.5")).toBe(-3.5);
  });
  it("lives in the market address", () => {
    const hash = "#/market?sort=pe&yield=5..&pe=..15";
    expect(parseRoute(hash)).toMatchObject({ name: "market", ranges: { yield: [5, null], pe: [null, 15] } });
    expect(routeToHash(parseRoute(hash))).toBe(hash);
    expect(parseRoute("#/market?pe=junk")).toMatchObject({ ranges: undefined });
  });
});

describe("inRanges", () => {
  it("includes the bounds and combines conditions", () => {
    expect(codes({ yield: [5, null] })).toEqual(["1101", "2603"]);
    expect(codes({ yield: [5, null], pe: [null, 10] })).toEqual(["2603"]);
    expect(codes({ pb: [null, 1] })).toEqual(["1101", "2603"]);
  });
  it("reads each figure in the unit shown on screen", () => {
    expect(codes({ val: [50, null] })).toEqual(["0050", "2330", "2603"]);
    expect(codes({ chg: [5, null] })).toEqual(["1101"]);
    expect(codes({ chg: [null, -5] })).toEqual(["9999"]);
  });
  it("compares the rounded figure the table displays", () => {
    expect(inRanges(row("1", 0.049996, 1, null, null, null), { chg: [5, null] })).toBe(true);
  });
  it("never lets a missing figure pass, and counts those rows apart", () => {
    expect(codes({ pe: [null, 999999] })).toEqual(["1101", "2330", "2603"]);
    expect(countUnpublished(ROWS, { pe: [null, 999999] })).toBe(2);
    expect(countUnpublished(ROWS, { pe: [null, 10], yield: [1, null] })).toBe(2);
    expect(countUnpublished(ROWS, undefined)).toBe(0);
  });
});

describe("describeRange", () => {
  it("reads as a condition", () => {
    expect(describeRange("yield", [5, null])).toBe("殖利率 5% 以上");
    expect(describeRange("pe", [null, 15])).toBe("本益比 15 倍以下");
    expect(describeRange("chg", [-5, 5])).toBe("漲跌幅 -5 到 5%");
  });
});
