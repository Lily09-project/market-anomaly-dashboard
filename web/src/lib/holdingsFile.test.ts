import { describe, expect, it } from "vitest";
import { HOLDINGS_LIMIT } from "./holdings";
import { backupFile, readBackup } from "./holdingsFile";

const HOLDINGS = [{ symbol: "2330", shares: 1500, cost: 612.5 }, { symbol: "00878", shares: 3000, cost: 21.3333 }];
const file = (over: Record<string, unknown> = {}) => JSON.stringify({ ...JSON.parse(backupFile(HOLDINGS, new Date("2026-12-27T00:00:00Z")).text), ...over });

describe("holdings backup", () => {
  it("comes back exactly as it was saved, dated by the day in Taiwan", () => {
    const { name, text } = backupFile(HOLDINGS, new Date("2026-12-26T16:30:00Z"));
    expect(name).toBe("holdings-2026-12-27.json");
    expect(readBackup(text)).toEqual({ ok: true, holdings: HOLDINGS, saved: "2026-12-27", skipped: 0 });
  });

  it("refuses other files and other versions", () => {
    for (const text of ["", "holdings", "null", "[]", "{}", file({ kind: "snapshot" }), file({ holdings: "2330" })]) expect(readBackup(text)).toEqual({ ok: false, reason: "這不是持股備份檔。" });
    expect(readBackup(file({ version: 2 }))).toEqual({ ok: false, reason: "這個備份檔的版本不同，讀不了。" });
    expect(readBackup(file({ holdings: [] }))).toEqual({ ok: false, reason: "這個備份檔裡沒有可以用的持股。" });
  });

  it("leaves out what makes no sense and says how many", () => {
    const [good] = HOLDINGS;
    const bad = [null, 5, { symbol: "2317", shares: "10", cost: 1 }, { symbol: "2317", shares: 1.5, cost: 1 }, { symbol: "2317", shares: 10, cost: -1 }, { symbol: "<b>", shares: 1, cost: 1 }, { symbol: "2330|1|1", shares: 1, cost: 1 }, good];
    expect(readBackup(file({ holdings: [good, ...bad], saved: "yesterday" }))).toEqual({ ok: true, holdings: [good], saved: null, skipped: bad.length });
  });

  it("keeps to the same limit as the page", () => {
    const many = Array.from({ length: HOLDINGS_LIMIT + 4 }, (_, i) => ({ symbol: String(1101 + i), shares: 1, cost: 1 }));
    expect(readBackup(file({ holdings: many }))).toMatchObject({ ok: true, skipped: 4 });
  });
});
