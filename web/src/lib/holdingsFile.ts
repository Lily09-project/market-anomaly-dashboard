import { decodeHoldings, encodeHoldings, type Holding } from "./holdings";

/** The holdings as a file the reader keeps, because clearing the browser deletes the only copy. */
const KIND = "market-regime-lab/holdings";
const VERSION = 1;
/** Thirty holdings need about 3 KB; anything far bigger is some other file. */
export const MAX_BACKUP_BYTES = 64 * 1024;

const TAIPEI_MS = 8 * 3_600_000;
const localDate = (now: Date) => new Date(now.getTime() + TAIPEI_MS).toISOString().slice(0, 10);

export function backupFile(holdings: readonly Holding[], now: Date): { name: string; text: string } {
  const date = localDate(now);
  return {
    name: `holdings-${date}.json`,
    text: `${JSON.stringify({ kind: KIND, version: VERSION, saved: date, holdings: holdings.map(({ symbol, shares, cost }) => ({ symbol, shares, cost })) }, null, 2)}\n`,
  };
}

export type Backup =
  | { ok: true; holdings: Holding[]; saved: string | null; skipped: number }
  | { ok: false; reason: string };

/** Entries that do not make sense are counted and left out; a file of another kind is refused. */
export function readBackup(text: string): Backup {
  const refuse = (reason: string): Backup => ({ ok: false, reason });
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return refuse("這不是持股備份檔。");
  }
  const file = data as { kind?: unknown; version?: unknown; saved?: unknown; holdings?: unknown } | null;
  if (typeof file !== "object" || file === null || file.kind !== KIND || !Array.isArray(file.holdings)) return refuse("這不是持股備份檔。");
  if (file.version !== VERSION) return refuse("這個備份檔的版本不同，讀不了。");
  const entries = file.holdings.map((entry: unknown) => {
    const { symbol, shares, cost } = (entry ?? {}) as Record<string, unknown>;
    return typeof symbol === "string" && typeof shares === "number" && typeof cost === "number" ? encodeHoldings([{ symbol, shares, cost }])[0]! : "";
  });
  const holdings = decodeHoldings(entries);
  if (holdings.length === 0) return refuse("這個備份檔裡沒有可以用的持股。");
  const saved = typeof file.saved === "string" && /^\d{4}-\d{2}-\d{2}$/.test(file.saved) ? file.saved : null;
  return { ok: true, holdings, saved, skipped: entries.length - holdings.length };
}
