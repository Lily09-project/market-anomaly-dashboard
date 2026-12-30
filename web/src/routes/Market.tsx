import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useDataset, useDocumentTitle, useRoute } from "../app/hooks";
import { Answer, PageHead } from "../components/PageHead";
import { ScrollRegion } from "../components/ScrollRegion";
import { MarketFilters } from "../components/MarketFilters";
import { Sparkline } from "../components/Sparkline";
import { Gate } from "../components/States";
import { formatNumber, formatSignedCount, formatSignedPercent } from "../lib/format";
import { countUnpublished } from "../lib/marketFilters";
import { isEtf, marketBreadth, moveCounts, selectMarketRows, turnoverBands } from "../lib/marketTable";
import { useStoredList } from "../lib/storedList";
import { parseRoute, routeToHash, type MarketKind, type MarketSort, type Route } from "../lib/router";
import type { Overview, TwseMarket } from "../lib/types";
import "./Market.css";

type MarketRoute = Extract<Route, { name: "market" }>;
const PAGE = 100;

const SCREENS_KEY = "market:saved-screens";

function SavedScreens({ route, onApply }: { route: MarketRoute; onApply: (route: MarketRoute) => void }) {
  const { ids, change, temporary } = useStoredList(SCREENS_KEY);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const items = ids.flatMap((entry) => {
    try {
      const [label, hash]: unknown[] = JSON.parse(entry);
      if (typeof label !== "string" || typeof hash !== "string") return [];
      const saved = parseRoute(hash);
      return saved.name === "market" ? [{ entry, label, saved }] : [];
    } catch { return []; }
  });
  return <details>
    <summary>保存的篩選條件</summary>
    <form className="row" onSubmit={(event) => {
      event.preventDefault();
      const label = name.trim();
      if (!label) return;
      if (items.some((item) => item.label === label)) { setMessage("已有同名條件。"); return; }
      const next = [...items.map((item) => item.entry), JSON.stringify([label, routeToHash(route)])];
      if (next.length > 8 || JSON.stringify(next).length > 4096) { setMessage("儲存空間已滿，請先移除一組條件。"); return; }
      change(next);
      setName("");
      setMessage("已保存目前篩選。");
    }}>
      <label className="field">條件名稱<input className="input" value={name} maxLength={30} onChange={(event) => setName(event.target.value)} /></label>
      <button type="submit" className="btn" disabled={!name.trim()}>儲存篩選</button>
    </form>
    <p role="status">{temporary ? "瀏覽器無法儲存，目前條件僅保留於這次瀏覽。" : message}</p>
    {items.length > 0 && <ul className="stack">{items.map(({ entry, label, saved }) => <li className="row" key={entry}>
      <button type="button" className="btn" onClick={() => { onApply(saved); setMessage("已套用「" + label + "」。"); }}>套用 {label}</button>
      <button type="button" className="btn" aria-label={"移除 " + label} onClick={() => {
        change(items.filter((item) => item.entry !== entry).map((item) => item.entry));
        setMessage("已移除「" + label + "」。");
      }}>移除</button>
    </li>)}</ul>}
  </details>;
}

function MoveDistribution({ rows }: Pick<TwseMarket, "rows">) {
  const counts = useMemo(() => moveCounts(rows), [rows]);
  const max = Math.max(...counts);
  if (!max) return null;
  const labels = ["≤−5%", "−5~−2", "−2~0", "平盤", "0~2", "2~5", "≥5%"];
  return (
    <figure className="moves">
      <figcaption>漲跌幅分布 <span>檔數 · 排除缺值</span></figcaption>
      <div className="moves-plot">
        {counts.map((count, i) => (
          <div key={i} data-direction={Math.sign(i - 3)}>
            <span>{count}</span>
            <i aria-hidden="true" style={{ height: `${(count / max) * 3.25}rem` }} />
            <small>{labels[i]}</small>
          </div>
        ))}
      </div>
      <div className="moves-note">單位 % · 恰為 2% 或 5% 時歸入幅度較大組</div>
    </figure>
  );
}

function TurnoverDistribution({ rows }: Pick<TwseMarket, "rows">) {
  const bands = useMemo(() => turnoverBands(rows), [rows]);
  const total = bands.reduce((sum, band) => sum + band.value, 0);
  if (!total) return null;
  const labels = ["未滿 1 千萬", "1 千萬–1 億", "1–10 億", "10–100 億", "100 億以上"];
  return (
    <section className="card turnover" aria-labelledby="turnover-title">
      <h2 id="turnover-title">成交值分布</h2>
      <ScrollRegion label="成交值分布">
        <table data-testid="turnover-table">
          <thead>
            <tr>
              <th scope="col">單檔成交值</th>
              <th scope="col" className="num">檔數</th>
              <th scope="col" className="num">占總成交值</th>
              <th aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {bands.map((band, i) => (
              <tr key={labels[i]}>
                <th scope="row">{labels[i]}</th>
                <td className="num">{band.count.toLocaleString("zh-TW")}</td>
                <td className="num">{((band.value / total) * 100).toFixed(1)}%</td>
                <td className="turnover-bar" aria-hidden="true"><i style={{ width: `${(band.value / total) * 100}%` }} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </section>
  );
}

const SORTS: { value: MarketSort; label: string }[] = [
  { value: "code", label: "代號" },
  { value: "change_pct", label: "漲跌幅" },
  { value: "value_twd", label: "成交值" },
  { value: "pe", label: "本益比" },
  { value: "dividend_yield_pct", label: "殖利率" },
  { value: "pb", label: "淨值比" },
  { value: "margin_change", label: "融資增減" },
];

const KINDS: { value: MarketKind | undefined; label: string }[] = [
  { value: undefined, label: "全部" },
  { value: "stock", label: "股票" },
  { value: "etf", label: "ETF" },
];

const hundredMillion = (value: number | null) => (value === null ? "—" : formatNumber(value / 1e8, 2));

/** Trading days in the trend column: about three months. */
const TREND_DAYS = 60;

function MarketView({ market, overview, route }: { market: TwseMarket; overview: Overview; route: MarketRoute }) {
  const [, navigate] = useRoute();
  const [query, setQuery] = useState(route.q ?? "");
  const searchField = useRef<HTMLInputElement>(null);
  const deferred = useDeferredValue(query);
  const sort = route.sort ?? "code";
  const desc = route.desc ?? false;
  // Paging resets whenever the search, sort or filter changes.
  const filterKey = `${deferred}|${sort}|${desc}|${route.kind ?? ""}|${JSON.stringify(route.ranges ?? {})}`;
  const [paging, setPaging] = useState({ key: filterKey, limit: PAGE });
  const limit = paging.key === filterKey ? paging.limit : PAGE;
  const analysed = new Set(overview.symbols.filter((s) => !s.is_control).map((s) => s.symbol));
  // The last 60 closes of each analysed symbol, for the trend column.
  const trends = useMemo(
    () => new Map(overview.symbols.filter((s) => !s.is_control).map((s) => [s.symbol, s.close.slice(-TREND_DAYS)])),
    [overview],
  );

  // Back/forward or the nav link can change ?q= while this page stays mounted:
  // adopt the URL's search unless it is the one this box just wrote.
  const [syncedQ, setSyncedQ] = useState(route.q);
  if (route.q !== syncedQ) {
    setSyncedQ(route.q);
    if ((query.trim() || undefined) !== route.q) setQuery(route.q ?? "");
  }

  // Keep the search in the URL without adding a history entry per keystroke;
  // wait for the deferred value to settle so a stale one is never written back.
  useEffect(() => {
    if (deferred !== query) return;
    const q = deferred.trim() || undefined;
    if (q !== route.q) navigate({ ...route, q }, { replace: true });
  }, [deferred, query, navigate, route]);

  if (market.status === "unavailable" || market.trade_date === null) {
    return (
      <p className="notice" data-testid="market-unavailable">
        這次更新沒有取得證交所全市場資料，下次排程會再試。
      </p>
    );
  }
  const rows = selectMarketRows(market.rows, { q: deferred, sort, desc, kind: route.kind, ranges: route.ranges });
  const unpublished = route.ranges ? countUnpublished(selectMarketRows(market.rows, { q: deferred, kind: route.kind }), route.ranges) : 0;
  const shown = rows.slice(0, limit);
  const sortLabel = SORTS.find((option) => option.value === sort)?.label ?? "代號";
  const hasFilters = Boolean(query.trim() || route.kind || route.ranges);
  const clearFilters = () => {
    setQuery("");
    navigate({ ...route, q: undefined, kind: undefined, ranges: undefined }, { replace: true });
    searchField.current?.focus();
  };
  const breadth = marketBreadth(market.rows);
  const byValue = { name: "market", sort: "value_twd", desc: true } as const;
  const total = Math.max(market.rows.length, 1);
  const share = (n: number) => `${((n / total) * 100).toFixed(1)}%`;
  const sortDirection = (column: MarketSort) => sort === column ? (desc ? "descending" : "ascending") : undefined;

  return (
    <div className="stack">
      <Answer title={breadth.up === breadth.down ? "漲跌家數相同" : breadth.up > breadth.down ? `漲多跌少，${breadth.up.toLocaleString("zh-TW")} 檔上漲` : `跌多漲少，${breadth.down.toLocaleString("zh-TW")} 檔下跌`}>
        {market.trade_date} 收盤，上漲 {share(breadth.up)}、下跌 {share(breadth.down)}。{" "}
        <a href={routeToHash({ name: "forecast" })}>看台股與美股風險預測</a>
      </Answer>
      {market.status === "sample" && (
        <p className="notice" data-testid="market-sample">
          預覽用合成數值，正式網站會換成證交所 OpenAPI 的全部上市證券。
        </p>
      )}
      <section className="market-breadth" aria-label={`${market.trade_date} 全市場概況`} data-testid="market-breadth">
        <div className="breadth-tape">
          <dl className="breadth-figures">
            <div>
              <dt>上漲</dt>
              <dd className="breadth-value" data-sign="1">
                {breadth.up.toLocaleString("zh-TW")}
              </dd>
            </div>
            <div>
              <dt>下跌</dt>
              <dd className="breadth-value" data-sign="-1">
                {breadth.down.toLocaleString("zh-TW")}
              </dd>
            </div>
            <div>
              <dt>平盤／無漲跌資料</dt>
              <dd className="breadth-value">{breadth.flat.toLocaleString("zh-TW")}</dd>
            </div>
            <div>
              <dt>總成交值</dt>
              <dd className="breadth-value">
                {Math.round(breadth.value / 1e8).toLocaleString("zh-TW")} <span className="breadth-unit">億</span>
              </dd>
              {!(sort === byValue.sort && desc) && (
                <dd>
                  <a className="breadth-link" href={routeToHash(byValue)}>
                    看成交值排行 →
                  </a>
                </dd>
              )}
            </div>
          </dl>
          <div className="breadth-split">
            <span>上漲 {share(breadth.up)}</span>
            <span>下跌 {share(breadth.down)}</span>
          </div>
          <div className="breadth-bar" aria-hidden="true">
            <span data-sign="1" style={{ flexGrow: breadth.up }} />
            <span style={{ flexGrow: breadth.flat }} />
            <span data-sign="-1" style={{ flexGrow: breadth.down }} />
          </div>
        </div>
        <MoveDistribution rows={market.rows} />
      </section>
      <section className="quote-board" aria-labelledby="board-title">
        <div className="quote-board-head">
          <h2 id="board-title">盤後報價表</h2>
          <p className="muted">{market.trade_date} 收盤</p>
        </div>
        <section className="market-controls" aria-label="篩選報價">
          <label className="field market-search">
            <span>搜尋代號或名稱</span>
            <input ref={searchField} className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="例如 2330 或 台積" maxLength={40} />
          </label>
          <label className="field market-sort">
            <span>排序</span>
            <select className="input" value={sort} onChange={(e) => navigate({ ...route, q: query.trim() || undefined, sort: e.target.value as MarketSort }, { replace: true })}>
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="segmented">
            <legend>方向</legend>
            {[false, true].map((d) => (
              <label key={String(d)}>
                <input type="radio" name="direction" checked={desc === d} onChange={() => navigate({ ...route, q: query.trim() || undefined, desc: d || undefined }, { replace: true })} />
                <span>{d ? "由大到小" : "由小到大"}</span>
              </label>
            ))}
          </fieldset>
          <fieldset className="segmented market-kind">
            <legend>類型</legend>
            {KINDS.map((k) => (
              <label key={k.label}>
                <input type="radio" name="kind" checked={route.kind === k.value} onChange={() => navigate({ ...route, q: query.trim() || undefined, kind: k.value }, { replace: true })} />
                <span>{k.label}</span>
              </label>
            ))}
          </fieldset>
          <MarketFilters ranges={route.ranges ?? {}} onChange={(ranges) => navigate({ ...route, q: query.trim() || undefined, ranges: Object.keys(ranges).length ? ranges : undefined }, { replace: true })} />
          <SavedScreens route={{ ...route, q: query.trim() || undefined }} onApply={(saved) => {
            setQuery(saved.q ?? "");
            navigate(saved, { replace: true });
          }} />
          <div role="group" aria-label="報價結果" className="market-results">
            <p role="status" data-testid="market-count">
              <strong>{rows.length.toLocaleString("zh-TW")}</strong> 檔
              {rows.length > shown.length && <span className="muted"> · 顯示前 {shown.length} 檔</span>}
              {unpublished > 0 && <span className="muted"> · 另有 {unpublished.toLocaleString("zh-TW")} 檔沒有公布所選數值，不列入</span>}
            </p>
            <span className="market-sort-summary">
              {sortLabel} <span aria-hidden="true">{desc ? "↓" : "↑"}</span>
              <span className="visually-hidden">{desc ? "由大到小" : "由小到大"}</span>
            </span>
            {hasFilters && <button type="button" className="btn market-clear" onClick={clearFilters}>清除篩選</button>}
          </div>
        </section>
        <ScrollRegion label="全市場盤後資料表" className="quote-scroll">
          <table className="market-table" data-testid="market-table">
            <thead>
              <tr>
                <th scope="col" aria-sort={sortDirection("code")}>代號</th>
                <th scope="col">名稱</th>
                <th scope="col" className="num">收盤</th>
                <th scope="col" className="num" aria-sort={sortDirection("change_pct")}>漲跌幅</th>
                <th scope="col" className="num" aria-sort={sortDirection("value_twd")}>成交值（億）</th>
                <th scope="col" className="num" aria-sort={sortDirection("pe")}>本益比</th>
                <th scope="col" className="num" aria-sort={sortDirection("dividend_yield_pct")}>殖利率</th>
                <th scope="col" className="num" aria-sort={sortDirection("pb")}>淨值比</th>
                <th scope="col" className="num" aria-sort={sortDirection("margin_change")}>融資增減（張）</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                // Colour by the figure as displayed: a change that rounds to 0.00% is flat, not up or down.
                const sign = r[4] === null ? undefined : Math.sign(Number((r[4] * 100).toFixed(2)));
                return (
                  <tr key={r[0]}>
                    <th scope="row" className="mono" data-sorted={sort === "code"}>
                      {r[0]}
                    </th>
                    <td className="market-name">
                      {analysed.has(r[0]) ? (
                        <a href={routeToHash({ name: "stock", symbol: r[0] })} title="看這檔的個股頁">
                          {r[1]}
                        </a>
                      ) : (
                        r[1]
                      )}
                      {isEtf(r[0]) && <span className="tag market-etf">ETF</span>}
                      {trends.has(r[0]) && <Sparkline values={trends.get(r[0])!} label={`近 ${TREND_DAYS} 個交易日`} />}
                    </td>
                    <td className="num market-close">{formatNumber(r[2], 2)}</td>
                    <td className="num market-change" data-sign={sign} data-sorted={sort === "change_pct"}>
                      {formatSignedPercent(r[4], 2)}
                    </td>
                    <td className="num" data-sorted={sort === "value_twd"}>{hundredMillion(r[5])}</td>
                    <td className="num" data-sorted={sort === "pe"}>{formatNumber(r[6], 2)}</td>
                    <td className="num" data-sorted={sort === "dividend_yield_pct"}>{r[7] === null ? "—" : `${formatNumber(r[7], 2)}%`}</td>
                    <td className="num" data-sorted={sort === "pb"}>{formatNumber(r[8], 2)}</td>
                    <td className="num" data-sorted={sort === "margin_change"}>{formatSignedCount(r[10])}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollRegion>
        {rows.length === 0 && (
          <div className="state state-empty market-empty">
            <strong>{deferred.trim() ? `找不到符合「${deferred.trim()}」的證券` : "目前的篩選條件沒有結果"}</strong>
            <p className="muted">{route.ranges ? "放寬或移除一個條件再試試。" : "試試代號或名稱的一部分，或把類型切回「全部」。"}</p>
            {hasFilters && market.rows.length > 0 && <button type="button" className="btn" onClick={clearFilters}>清除搜尋與條件</button>}
          </div>
        )}
        {rows.length > shown.length && (
          <button type="button" className="btn market-more" onClick={() => setPaging({ key: filterKey, limit: limit + PAGE })}>
            再顯示 {Math.min(PAGE, rows.length - shown.length)} 檔
          </button>
        )}
      </section>
      <TurnoverDistribution rows={market.rows} />
      <details className="card">
        <summary>資料來源與欄位說明</summary>
        <p>來源：<a href="https://openapi.twse.com.tw/">證交所 OpenAPI</a>（STOCK_DAY_ALL、BWIBBU_ALL、MI_MARGN），依<a href="https://data.gov.tw/license">政府資料開放授權條款</a>使用。</p>
        <p>無成交時收盤顯示「—」。ETF 不列估值；紅漲、綠跌。</p>
      </details>
    </div>
  );
}

export default function Market({ route }: { route: MarketRoute }) {
  useDocumentTitle("全市場");
  const market = useDataset("twse_market.json");
  const overview = useDataset("overview.json");
  return (
    <div className="page">
      {/* Everything above the gate is static, so nothing in the first screen moves when data arrives (CLS). */}
      <PageHead title="全市場盤後一覽">上市股票與 ETF 最新盤後報價。點選有連結的標的可看研究。非即時報價，非投資建議。</PageHead>
      <Gate<[TwseMarket, Overview]> states={[market, overview]}>{(m, o) => <MarketView market={m} overview={o} route={route} />}</Gate>
    </div>
  );
}
