import { useStoredList } from "../lib/storedList";
import { routeToHash } from "../lib/router";
import { WATCH_KEY, WATCH_LIMIT } from "../lib/watch";
import { Icon } from "./Icon";
import "./WatchButton.css";

/** Adds the symbol on screen to the watchlist, with a way to the list once it holds something. */
export function WatchButton({ symbol, name }: { symbol: string; name: string }) {
  const { ids, change } = useStoredList(WATCH_KEY);
  const saved = ids.includes(symbol);
  const full = !saved && ids.length >= WATCH_LIMIT;
  return (
    <span className="watch-tools">
      <button type="button" className="btn watch-button" data-saved={saved || undefined} disabled={full}
        onClick={() => change(saved ? ids.filter((id) => id !== symbol) : [...ids, symbol])}>
        <Icon name="watch" size={16} />
        {full ? `自選已滿 ${WATCH_LIMIT} 檔` : saved ? "移出自選" : "加入自選"}
        <span className="visually-hidden"> {symbol} {name}</span>
      </button>
      <a className="watch-link" href={routeToHash({ name: "watch" })}>看自選</a>
    </span>
  );
}
