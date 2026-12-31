import {Research} from "../components/Research";
import { HomeDesk } from "../components/Desk";
import { useMemo, useState, type CSSProperties } from "react";
import { useDataset, useDocumentTitle, useRoute } from "../app/hooks";
import { ErrorState } from "../components/States";
import { SymbolSearch } from "../components/SymbolSearch";
import { formatNumber, formatPercent, formatSignedPercent } from "../lib/format";
import { decodeHoldings, HOLDINGS_KEY, quoteBook, valuePortfolio } from "../lib/holdings";
import { formatMoney } from "../lib/bought";
import { homeClose, homeFinding, homeLeaders, homeQuotes, turnoverText, type Close, type Finding, type Leader } from "../lib/home";
import { routeToHash, type Route } from "../lib/router";
import { useStoredList } from "../lib/storedList";
import { directionOf, WATCH_KEY } from "../lib/watch";
import type { LeaderKind, Provenance, Summary } from "../lib/types";
import "./Home.css";

const JOURNEY: { name: "regimes" | "events" | "backtest" | "stress"; label: string; question: string }[] = [
  { name: "regimes", label: "市場狀態", question: "現在處於哪一種狀態？" },
  { name: "events", label: "異常事件", question: "大漲大跌之後，報酬可以預測嗎？" },
  { name: "backtest", label: "誠實回測", question: "漂亮的回測，是實力還是運氣？" },
  { name: "stress", label: "壓力測試", question: "接下來 60 天，壞情況會虧多少？" },
];

const DOT_COLUMNS = 24;

/** One dot per stock, so the share can be seen as well as read. Drawn as two paths, not hundreds of elements. */
function DotField({ filled, total, label, color }: { filled: number; total: number; label: string; color?: string }) {
  const dots = (from: number, to: number) => {
    let d = "";
    for (let i = from; i < to; i += 1) d += `M${(i % DOT_COLUMNS) * 10 + 5} ${Math.floor(i / DOT_COLUMNS) * 10 + 5}h.01`;
    return d;
  };
  return (
    <svg className="dot-field" role="img" aria-label={label} viewBox={`0 0 ${DOT_COLUMNS * 10} ${Math.max(Math.ceil(total / DOT_COLUMNS), 1) * 10}`}
      style={color ? ({ "--dot": color } as CSSProperties) : undefined} strokeWidth={6.8}>
      <path d={dots(filled, total)} />
      <path className="is-on" d={dots(0, filled)} />
    </svg>
  );
}

const share = (count: number, total: number) => formatPercent(count / total, 1);

/**
 * The first screen: how the market closed, and a way to any stock. The page name is static so it paints at once;
 * the headline and the bar keep their height while loading (no CLS).
 */
function Cover({ close, pending, summary }: { close: Close | null; pending: string; summary: Summary | null }) {
  const loading = pending === "…";
  const total = close ? close.up + close.down + close.flat : 1;
  return (
    <header className="cover">
      <div className="cover-copy" aria-busy={loading}>
        <h1 className="cover-name">臺股收盤重點</h1>
        <p className="cover-verdict" data-testid="cover-verdict">
          {close ? <><span>{close.lines[0]}</span><span>{close.lines[1]}</span></> : <span>{loading ? "正在整理收盤…" : "目前讀不到收盤資料"}</span>}
        </p>
        <div className="cover-breadth">
          <span className="cover-bar" aria-hidden="true">{close && ([["1", close.up], ["0", close.flat], ["-1", close.down]] as const).map(([sign, count]) => <i key={sign} data-sign={sign} style={{ width: `${(count / total) * 100}%` }} />)}</span>
          <p className="muted small">{close ? `${close.date} 收盤，${close.whole ? "上市股票與 ETF " : "本站追蹤的標的"}共 ${total.toLocaleString("en-US")} 檔。` : loading ? "收盤資料載入中" : "收盤資料"}</p>
        </div>
      </div>
      <Lookup summary={summary} />
      <div className="cover-actions">
        <a className="btn btn-primary" href={routeToHash({ name: "holdings" })}>記下持股，看賺賠</a>
        <a className="btn" href={routeToHash({ name: "bought", symbol: "2330" })}>如果當時買了台積電</a>
        <a className="btn" href={routeToHash({ name: "market" })}>看全市場報價</a>
      </div>
    </header>
  );
}

/** Straight to one stock: search it, or tap one from the watchlist. */
function Lookup({ summary }: { summary: Summary | null }) {
  const [, navigate] = useRoute();
  const { ids } = useStoredList(WATCH_KEY);
  const options = useMemo(() => (summary?.symbols ?? []).map((s) => ({ symbol: s.symbol, name: s.name, close: s.close, change: s.change, isControl: s.is_control })), [summary]);
  const { quotes, own } = homeQuotes(summary, ids);
  return (
    <section className="lookup" aria-labelledby="lookup-title">
      <h2 id="lookup-title">查一檔股票</h2>
      <SymbolSearch id="home-lookup" labelledBy="lookup-title" shortcut placeholder="輸入代號或名稱，例如 2330" options={options} value="" onChange={(symbol) => navigate({ name: "stock", symbol })} />
      <div className="lookup-list">
        <p className="muted small">{own ? <>我的自選，<a href={routeToHash({ name: "watch" })}>看全部 {ids.length} 檔</a></> : "常看的標的"}</p>
        <ul>
          {quotes.map((s) => (
            <li key={s.symbol}>
              <a href={routeToHash({ name: "stock", symbol: s.symbol })}>
                <span>{s.symbol} {s.name}</span>
                <span className="lookup-change" data-sign={directionOf(s.change)}>{formatNumber(s.close, 2)}{"\u3000"}{formatSignedPercent(s.change, 2)}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const LEADERS: { kind: LeaderKind; title: string; all: Extract<Route, { name: "market" }> }[] = [
  { kind: "up", title: "漲最多", all: { name: "market", sort: "change_pct", desc: true } },
  { kind: "down", title: "跌最多", all: { name: "market", sort: "change_pct" } },
  { kind: "active", title: "成交最多", all: { name: "market", sort: "value_twd", desc: true } },
];

/** The day's rankings: three lists side by side, one at a time on a phone. */
function Leaders({ leaders, date }: { leaders: Record<LeaderKind, Leader[]> | null; date: string }) {
  const [shown, setShown] = useState<LeaderKind>("up");
  return (
    <section className="leaders" aria-labelledby="leaders-title" aria-busy={!leaders} data-testid="leaders">
      <div className="leaders-head">
        <h2 id="leaders-title">漲跌與成交排行</h2>
        <p className="muted small">{date ? `${date} 收盤，上市股票與 ETF` : "收盤資料載入中"}</p>
        <a href={routeToHash({ name: "heatmap" })}>看盤面熱力圖</a>
      </div>
      <div className="leaders-tabs" role="group" aria-label="選擇排行">
        {LEADERS.map(({ kind, title }) => <button key={kind} type="button" className="btn" aria-pressed={shown === kind} onClick={() => setShown(kind)}>{title}</button>)}
      </div>
      <div className="leaders-lists">
        {LEADERS.map(({ kind, title, all }) => (
          <section key={kind} data-shown={shown === kind} aria-labelledby={`leaders-${kind}`}>
            <h3 id={`leaders-${kind}`}>{title}</h3>
            <ol>
              {leaders?.[kind].map((s) => (
                <li key={s.symbol}>
                  <a href={routeToHash(s.tracked ? { name: "stock", symbol: s.symbol } : { name: "market", q: s.symbol })}>
                    <span className="leaders-name">{s.symbol} {s.name}</span>
                    <span className="leaders-figure">{kind === "active" ? turnoverText(s.value) : formatNumber(s.close, 2)}</span>
                    <span className="leaders-change" data-sign={directionOf(s.change)}>{formatSignedPercent(s.change, 2)}</span>
                  </a>
                </li>
              ))}
            </ol>
            {leaders?.[kind].length === 0 && <p className="muted small">這一天沒有{kind === "active" ? "成交" : kind === "up" ? "上漲" : "下跌"}的標的。</p>}
            <a className="leaders-all" href={routeToHash(all)}>看{title}的完整排行</a>
          </section>
        ))}
      </div>
    </section>
  );
}

/** What the site found by testing every stock, one card per question. */
function Shares({ finding, pending }: { finding: Finding | null; pending: string }) {
  const n = finding?.n ?? 251;
  return (
    <section className="cover-research" aria-labelledby="research-title">
      <h2 id="research-title">把 {finding ? `${n} 檔` : ""}臺股拿來檢驗，結果是</h2>
      <div className="cover-shares">
        <section className="cover-share" data-testid="losing-finding" aria-busy={!finding}>
          <div className="cover-share-head">
            <h3>均線策略輸給買進持有</h3>
            <span className="cover-share-value">{finding ? share(finding.losing, finding.n) : pending}</span>
          </div>
          <DotField filled={finding?.losing ?? 0} total={n} label={finding ? `${finding.n} 檔中 ${finding.losing} 檔輸給買進持有` : "計算中"} />
          <p className="muted small">{finding ? <>{finding.n} 檔中有 {finding.losing} 檔，放到沒看過的資料裡，表現比不上買進後不動。<a href={routeToHash({ name: "backtest" })}>看怎麼檢驗</a></> : "計算中"}</p>
        </section>
        <section className="cover-share" data-testid="headline-finding" aria-busy={!finding}>
          <div className="cover-share-head">
            <h3>{finding?.pboCount === 0 ? "資料不足以判斷" : "回測漂亮，之後卻掉到後段"}</h3>
            <span className="cover-share-value">{finding && finding.pboCount > 0 ? share(finding.overfit, finding.pboCount) : pending}</span>
          </div>
          {(!finding || finding.pboCount > 0) && <DotField filled={finding?.overfit ?? 0} total={finding?.pboCount ?? 251} color="var(--state-1)" label={finding ? `${finding.pboCount} 檔中 ${finding.overfit} 檔的回測過度擬合機率達 50%` : "計算中"} />}
          <p className="muted small">
            {finding ? `可判斷的 ${finding.pboCount} 檔中有 ${finding.overfit} 檔：過去最好的參數，之後多半掉到後段（過度擬合機率達 50%）。` : "計算中"}
          </p>
        </section>
        <section className="cover-share" aria-busy={!finding}>
          <div className="cover-share-head">
            <h3>目前波動偏大</h3>
            <span className="cover-share-value">{finding ? share(finding.stressed, finding.n) : pending}</span>
          </div>
          <DotField filled={finding?.stressed ?? 0} total={n} color="var(--state-2)" label={finding ? `${finding.n} 檔中 ${finding.stressed} 檔處於高波動` : "計算中"} />
          <p className="muted small">{finding ? <>{finding.n} 檔中有 {finding.stressed} 檔，模型判定目前屬於自己波動最大的狀態。<a href={routeToHash({ name: "regimes" })}>看市場狀態</a></> : "計算中"}</p>
        </section>
      </div>
    </section>
  );
}

function Colophon({ provenance, pending }: { provenance: Provenance | null; pending: string }) {
  const source = provenance ? (provenance.is_simulated ? "測試用合成資料" : provenance.provider === "finmind" ? "FinMind 臺股日行情" : "市場日資料") : pending;
  return (
    <dl className="cover-colophon" data-testid="hero-meta">
      <div>
        <dt>資料來源</dt>
        <dd>{source}</dd>
      </div>
      <div>
        <dt>期間</dt>
        <dd>
          {provenance ? (
            <>
              <span className="nowrap">{provenance.range.start}</span> 至 <strong className="nowrap">{provenance.range.end}</strong>
            </>
          ) : (
            pending
          )}
        </dd>
      </div>
      <div>
        <dt>交易日</dt>
        <dd>{provenance ? `${provenance.trading_days.toLocaleString("zh-TW")} 日，非即時` : pending}</dd>
      </div>
      <div className="cover-colophon-link">
        <dt className="visually-hidden">驗證</dt>
        <dd>
          <a href={routeToHash({ name: "data" })}>資料來源與驗證</a>
        </dd>
      </div>
    </dl>
  );
}

function Contents() {
  return (
    <nav className="contents" aria-labelledby="journey-title">
      <h2 id="journey-title" className="contents-title">
        想看研究？照這個順序
      </h2>
      <ol>
        {JOURNEY.map((step, i) => (
          <li key={step.name}>
            <a href={routeToHash({ name: step.name })}>
              <span className="contents-step" aria-hidden="true">
                {i + 1}
              </span>
              <span className="contents-text">
                <strong>{step.label}</strong>
                <span>{step.question}</span>
              </span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function PersonalMarket({ summary }: { summary: Summary | null }) {
  const { ids: held } = useStoredList(HOLDINGS_KEY);
  const { ids: watched } = useStoredList(WATCH_KEY);
  const [showHoldings, setShowHoldings] = useState(false);
  const holdings = useMemo(() => decodeHoldings(held), [held]);
  const portfolio = useMemo(() => showHoldings && summary && holdings.length ? valuePortfolio(holdings, quoteBook(summary, null)) : null, [holdings, showHoldings, summary]);
  const items = watched.length ? homeQuotes(summary, watched) : null;
  return <section className="card stack" aria-label="我的市場首頁">
    <h2>我的市場首頁</h2>
    <Research ids={watched} summary={summary}/>
    <div className="row">
      <a className="btn" href={routeToHash({ name: "watch" })}>查看自選清單</a>
      <a className="btn" href={routeToHash({ name: "holdings" })}>查看持股組合</a>
      {holdings.length > 0 && <button type="button" className="btn" aria-expanded={showHoldings} onClick={() => setShowHoldings(!showHoldings)}>
        {showHoldings ? "隱藏持股摘要" : "顯示持股摘要"}
      </button>}
    </div>
    {items?.own && <ul className="row">
      {items.quotes.map((quote) => <li key={quote.symbol}><a href={routeToHash({ name: "stock", symbol: quote.symbol })}>{quote.symbol} {quote.name}</a></li>)}
    </ul>}
    {showHoldings && <div aria-live="polite">
      <p>原有持股組合。使用首頁行情可估價 {portfolio?.rows.length ?? 0}／{holdings.length} 檔。</p>
      {portfolio?.rows.length ? <p>已估價市值 {formatMoney(portfolio.value)}，成本損益 {formatMoney(portfolio.gain)}（{formatSignedPercent(portfolio.gainRate)}）。</p>
        : <p>首頁暫無可估價行情，請到持股頁查看。</p>}
    </div>}
  </section>;
}

export default function Home() {
  useDocumentTitle("");
  const summary = useDataset("summary.json");
  const provenance = useDataset("provenance.json");
  const data = summary.status === "ready" ? summary.data : null;
  const finding = useMemo(() => (data ? homeFinding(data) : null), [data]);
  const close = useMemo(() => (data ? homeClose(data) : null), [data]);
  const leaders = useMemo(() => (data ? homeLeaders(data) : null), [data]);
  return (
    <div className="page page-home">
      <Cover close={close} summary={data} pending={summary.status === "loading" ? "…" : "—"} />
      {close && <section className="card" aria-label="盤勢摘要">
        <h2>盤勢摘要</h2>
        <div className="row">
          <strong>上漲 {close.up} 檔</strong><strong>下跌 {close.down} 檔</strong><span>持平 {close.flat} 檔</span>
          <span>漲跌家數差 {close.up - close.down} 檔</span>
        </div>
        <p className="muted small">{close.date} · {close.whole ? "上市股票與 ETF" : "本站追蹤標的"}</p>
      </section>}
      <HomeDesk stamp={close?.date??""}>
      <PersonalMarket summary={data} />
      <>{(leaders || summary.status === "loading") && <Leaders leaders={leaders} date={data?.market?.date ?? ""} />}</>
      {summary.status === "error" ? <ErrorState error={summary.error} /> : <Shares finding={finding} pending="…" />}
      <Contents />
      </HomeDesk>
      <Colophon provenance={provenance.status === "ready" ? provenance.data : null} pending={provenance.status === "loading" ? "…" : "—"} />
    </div>
  );
}
