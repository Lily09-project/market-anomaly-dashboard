import {Groups,Screener} from "../components/Research";
import { useMemo, useRef, useState } from "react";
import { useDataset, useDocumentTitle } from "../app/hooks";
import { StateChip } from "../components/Common";
import { MineTabs } from "../components/MineTabs";
import { Answer, PageHead } from "../components/PageHead";
import { ScrollRegion } from "../components/ScrollRegion";
import { Sparkline } from "../components/Sparkline";
import { Gate } from "../components/States";
import { SymbolSearch, toSymbolOptions } from "../components/SymbolSearch";
import { formatNumber, formatPercent, formatSignedPercent } from "../lib/format";
import { COMMON } from "../lib/home";
import { routeToHash } from "../lib/router";
import { useStoredList } from "../lib/storedList";
import { directionOf, sortWatch, WATCH_KEY, WATCH_LIMIT, watchHeadline, watchRows, type WatchRow, type WatchSort } from "../lib/watch";
import type { Overview, Regimes } from "../lib/types";
import "./Market.css";
import "./Watch.css";

const COLUMNS: { value: WatchSort; label: string }[] = [
  { value: "day", label: "單日" },
  { value: "month", label: "近 20 日" },
  { value: "volatility", label: "20 日波動" },
  { value: "drawdown", label: "距高點" },
];

function Summary({ rows, date }: { rows: WatchRow[]; date: string }) {
  const [wildest] = sortWatch(rows, "volatility");
  const [deepest] = sortWatch(rows, "drawdown");
  const tense = rows.filter((r) => r.tense).length;
  return (
    <Answer title={watchHeadline(rows)} testId="watch-headline">
      {date} 收盤。
      {wildest && wildest.volatility !== null && <>近 20 日波動最大的是 {wildest.symbol} {wildest.name}，年化 {formatPercent(wildest.volatility)}。</>}
      {deepest && deepest.drawdown < 0 && <>離高點最遠的是 {deepest.symbol} {deepest.name}，{formatSignedPercent(deepest.drawdown)}。</>}
      {tense > 0 && <>{tense} 檔目前處於自己波動最大的狀態。</>}
    </Answer>
  );
}

function Watchlist({ overview, regimes }: { overview: Overview; regimes: Regimes }) {
  const { ids, change, temporary } = useStoredList(WATCH_KEY);
  const [sort, setSort] = useState<WatchSort>("added");
  const [removed, setRemoved] = useState<{ symbol: string; label: string; at: number } | null>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const rows = useMemo(() => watchRows(overview, regimes, ids), [overview, regimes, ids]);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [group,choose]=useState<string[]|null>(null);
  const [screen,open]=useState(false);
  const shown = sortWatch(rows, sort).filter((row) =>
    (!group||group.includes(row.symbol)) && (row.symbol + " " + row.name).toLowerCase().includes(query.trim().toLowerCase()) &&
    (filter === "all" || (filter === "tense" ? row.tense : filter === "up" ? (row.day ?? 0) > 0 : (row.day ?? 0) < 0)));
  const options = useMemo(() => toSymbolOptions(overview.symbols.filter((s) => !s.is_control && !ids.includes(s.symbol))), [overview, ids]);
  const top = shown.slice(0, 3).map((r) => r.symbol);
  const date = overview.dates.at(-1) ?? "";
  const suggested = options.filter((o) => COMMON.includes(o.symbol));

  const remove = (row: WatchRow) => {
    setRemoved({ symbol: row.symbol, label: `${row.symbol} ${row.name}`, at: ids.indexOf(row.symbol) });
    change(ids.filter((id) => id !== row.symbol));
    // The pressed button is gone; the undo button is the closest thing to it.
    requestAnimationFrame(() => undo.current?.focus());
  };
  const restore = () => {
    if (!removed) return;
    if (!ids.includes(removed.symbol)) change([...ids.slice(0, removed.at), removed.symbol, ...ids.slice(removed.at)].slice(0, WATCH_LIMIT));
    setRemoved(null);
  };

  return (
    <>
      <details className="card" onToggle={e=>open(e.currentTarget.open)}><summary className="workbench-title">全站多條件選股</summary>{screen&&<Screener overview={overview} regimes={regimes}/>}</details>
      <Groups key={ids.join(",")} ids={ids} choose={x=>choose(x===ids?null:x)}/>
      {rows.length > 0 ? <Summary rows={rows} date={date} /> : (
        <Answer title="加入常看的標的，一頁比完">
          從下方搜尋加入，或先放幾檔大家常看的，之後隨時可以移出。
        </Answer>
      )}
      <section className="watch-add" aria-label="管理自選">
        <div className="field">
          <label htmlFor="watch-add">加入標的</label>
          {rows.length >= WATCH_LIMIT
            ? <p className="muted">已滿 {WATCH_LIMIT} 檔，移出一檔後可再加入。</p>
            : <SymbolSearch id="watch-add" label="加入標的" placeholder="輸入代號或名稱" options={options} value=""
              onChange={(symbol) => { setRemoved(null); change([...ids, symbol]); }} />}
        </div>
        {rows.length === 0 && suggested.length > 0 && (
          <div className="watch-suggest" role="group" aria-label="常看的標的">
            {suggested.map((o) => <button key={o.symbol} type="button" className="btn" onClick={() => change([...ids, o.symbol])}>＋ {o.symbol} {o.name}</button>)}
            {suggested.length > 1 && <button type="button" className="btn btn-primary" onClick={() => change([...ids, ...suggested.map((o) => o.symbol)])}>這 {suggested.length} 檔都加入</button>}
          </div>
        )}
        {top.length >= 2 && (
          <a className="btn" href={routeToHash({ name: "compare", symbol: top[0], against: top[1], also: top[2] })}>比較表中前 {top.length} 檔</a>
        )}
        <p className="muted small" role="status">
          {rows.length} / {WATCH_LIMIT} 檔。{temporary ? "瀏覽器無法儲存，關閉頁面後會清除。" : "只記在這個瀏覽器。"}
          {removed && <> 已移出 {removed.label}。<button ref={undo} type="button" className="link-button" onClick={restore}>復原</button></>}
        </p>
      </section>
      {rows.length > 0 && <section className="row" aria-label="篩選自選">
        <label className="field">自選搜尋<input className="input" type="search" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <label className="field">自選條件<select className="input" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">全部</option><option value="up">當日上漲</option><option value="down">當日下跌</option><option value="tense">高波動狀態</option>
        </select></label>
        <label className="field">排序依據<select className="input" value={sort} onChange={e => setSort(e.target.value as WatchSort)}>
          <option value="added">加入順序</option>{COLUMNS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select></label>
        <button className="btn" type="button" onClick={() => { setQuery(""); setFilter("all"); setSort("added"); }}>重設自選篩選</button>
        {!shown.length && <p role="status">沒有符合條件的自選標的。</p>}
      </section>}
      {rows.length > 0 && (
        <ScrollRegion label="自選標的比較表" className="quote-scroll">
          <table className="market-table watch-table" data-testid="watch-table">
            <thead>
              <tr>
                <th scope="col">
                  <button type="button" className="watch-sort" aria-pressed={sort === "added"} onClick={() => setSort("added")}>標的</button>
                </th>
                <th scope="col" className="num">收盤</th>
                {COLUMNS.map((c) => (
                  <th key={c.value} scope="col" className="num" aria-sort={sort === c.value ? (c.value === "drawdown" ? "ascending" : "descending") : undefined}>
                    <button type="button" className="watch-sort" onClick={() => setSort(c.value)}>{c.label}</button>
                  </th>
                ))}
                <th scope="col">市場狀態</th>
                <th scope="col">近 60 日</th>
                <th scope="col"><span className="visually-hidden">移出</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.symbol}>
                  <th scope="row"><a href={routeToHash({ name: "stock", symbol: r.symbol })}>{r.symbol} <span className="watch-name">{r.name}</span></a></th>
                  <td className="num market-close">{formatNumber(r.close, 2)}</td>
                  <td className="num market-change" data-sign={directionOf(r.day)}>{formatSignedPercent(r.day, 2)}</td>
                  <td className="num market-change" data-sign={r.month === null ? 0 : Math.sign(Number((r.month * 100).toFixed(1)))}>{formatSignedPercent(r.month)}</td>
                  <td className="num">{formatPercent(r.volatility)}</td>
                  <td className="num">{formatSignedPercent(r.drawdown)}</td>
                  <td className="watch-state">
                    {r.state === null ? "—" : <a href={routeToHash({ name: "regimes", symbol: r.symbol })}><StateChip state={r.state} labels={regimes.labels} /></a>}
                    {r.stateDays !== null && <span className="muted small"> 第 {r.stateDays} 天</span>}
                  </td>
                  <td><Sparkline values={r.trend} label="近 60 個交易日" /></td>
                  <td><button type="button" className="link-button" onClick={() => remove(r)}>移出<span className="visually-hidden"> {r.symbol} {r.name}</span></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      )}
      {rows.length > 0 && (
        <p className="muted small">
          點欄名排序，點「標的」回到加入順序。波動是近 20 個交易日的年化值，算法與風險變化頁相同；高點是 {overview.dates[0]} 以來的最高收盤價；市場狀態由各標的自己的歷史分出，不同標的不能直接比高低。
        </p>
      )}
    </>
  );
}

export default function Watch() {
  useDocumentTitle("我的自選");
  const overview = useDataset("overview.json");
  const regimes = useDataset("regimes.json");
  return (
    <div className="page stack">
      <PageHead title="我的自選">把常看的標的放在一起，看漲跌、波動和市場狀態。</PageHead>
      <MineTabs current="watch" />
      <Gate<[Overview, Regimes]> states={[overview, regimes]}>{(o, r) => <Watchlist overview={o} regimes={r} />}</Gate>
    </div>
  );
}
