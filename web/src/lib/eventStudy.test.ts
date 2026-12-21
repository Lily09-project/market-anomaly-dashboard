import { describe, expect, it } from "vitest";
import { dayThree } from "./eventStudy";

const study = {
  n: 5,
  post_offsets: [1, 3, 5],
  post_car: [null, 0.01234, null],
  post_low: [null, 0.001, null],
  post_high: [null, 0.02, null],
};

describe("dayThree", () => {
  it("uses the actual offset and the table precision", () => {
    expect(dayThree(study)).toEqual({
      car: 0.01234, estimate: "+1.23%", interval: "+0.10% 至 +2.00%", signal: "up",
    });
  });

  it.each(["post_low", "post_high"] as const)("keeps the estimate when %s is missing", (field) => {
    expect(dayThree({ ...study, [field]: [null, null, null] })).toMatchObject({
      car: 0.01234, interval: "無法估計", signal: "insufficient",
    });
  });

  it("does not claim significance on bounds alone", () => {
    expect(dayThree({ ...study, post_car: [0, null, 0] })).toMatchObject({
      car: null, estimate: "無法估計", signal: "insufficient",
    });
  });

  it("does not substitute another day or reuse stale values without events", () => {
    for (const data of [{ ...study, post_offsets: [1, 2, 4] }, { ...study, n: 0 }]) {
      expect(dayThree(data)).toEqual({
        car: null, estimate: "無法估計", interval: "無法估計", signal: "insufficient",
      });
    }
  });

  it("distinguishes zero from missing and includes a zero boundary", () => {
    expect(dayThree({ ...study, post_car: [null, 0], post_low: [null, 0] })).toMatchObject({
      car: 0, estimate: "0.00%", signal: "none",
    });
    expect(dayThree({ ...study, post_car: [null, -0.01], post_low: [null, -0.02], post_high: [null, -0.001] }).signal).toBe("down");
  });
});
