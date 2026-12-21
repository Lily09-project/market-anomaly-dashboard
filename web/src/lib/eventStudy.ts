import { formatSignedPercent } from "./format";
import type { Study } from "./types";

type PostStudy = Pick<Study, "n" | "post_offsets" | "post_car" | "post_low" | "post_high">;

export function dayThree(study: PostStudy) {
  const i = study.post_offsets.indexOf(3);
  const car = study.n > 0 ? study.post_car[i] ?? null : null;
  const low = study.n > 0 ? study.post_low[i] : null;
  const high = study.n > 0 ? study.post_high[i] : null;
  const estimate = car === null ? "無法估計" : formatSignedPercent(car, 2);
  const interval = low == null || high == null
    ? "無法估計"
    : `${formatSignedPercent(low, 2)} 至 ${formatSignedPercent(high, 2)}`;
  const signal = car === null || low == null || high == null
    ? "insufficient"
    : low > 0 ? "up" : high < 0 ? "down" : "none";
  return { car, estimate, interval, signal };
}
