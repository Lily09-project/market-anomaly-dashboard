import { useMemo, type CSSProperties } from "react";
import { useDataset, useDocumentTitle, useRoute } from "../app/hooks";
import { ErrorState } from "../components/States";
import { SymbolSearch } from "../components/SymbolSearch";
import { formatPercent, formatSignedPercent } from "../lib/format";
import { homeFinding, homeQuotes, type Finding } from "../lib/home";
import { routeToHash } from "../lib/router";
import { useStoredList } from "../lib/storedList";
import { directionOf, WATCH_KEY } from "../lib/watch";
import type { Provenance, Summary } from "../lib/types";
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
 * The first screen: how many moving-average strategies lose to doing nothing.
 * The page name is static so it paints at once; the finding keeps its height while loading (no CLS).
 */
function Cover({ finding, pending }: { finding: Finding | null; pending: string }) {
  const loading = pending === "…";
  return (
    <header className="cover">
      <div className="cover-finding" aria-busy={loading}>
        <div className="cover-copy">
          <h1 className="cover-name">漂亮的回測，經得起檢驗嗎？</h1>
          <p className="cover-verdict" data-testid="cover-verdict">
            {finding ? <><span>{finding.losing} 檔的均線策略，</span><span>輸給買進持有</span></> : <span>{loading ? "正在計算結論…" : "目前無法計算結論"}</span>}
          </p>
          <p className="lede">
            我們把{finding ? ` ${finding.n} 檔` : ""}臺股的均線策略放到沒看過的資料裡重跑
            {finding ? `，有 ${share(finding.losing, finding.n)} 的樣本外 Sharpe 比不上買進後不動。` : "，看它還贏不贏得過買進後不動。"}
          </p>
          <div className="cover-actions">
            <a className="btn btn-primary" href={routeToHash({ name: "backtest" })}>看回測如何被檢驗</a>
            <a className="btn" href={routeToHash({ name: "market" })}>看全市場報價</a>
          </div>
        </div>
        <div className="cover-dots">
          <DotField filled={finding?.losing ?? 0} total={finding?.n ?? 251} label={finding ? `${finding.n} 檔中 ${finding.losing} 檔輸給買進持有` : "計算中"} />
          <p className="dot-key">
            <span className="is-on">輸給買進持有 {finding ? `${finding.losing} 檔` : pending}</span>
            <span>沒有輸 {finding ? `${finding.n - finding.losing} 檔` : pending}</span>
          </p>
        </div>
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
      <div className="lookup-search">
        <h2 id="lookup-title">查一檔股票</h2>
        <SymbolSearch id="home-lookup" labelledBy="lookup-title" shortcut placeholder="輸入代號或名稱，例如 2330" options={options} value="" onChange={(symbol) => navigate({ name: "stock", symbol })} />
        <p className="lookup-more"><a href={routeToHash({ name: "bought", symbol: "2330" })}>如果當時買了台積電，現在值多少？</a></p>
      </div>
      <div className="lookup-list">
        <p className="muted small">{own ? <>我的自選，<a href={routeToHash({ name: "watch" })}>看全部 {ids.length} 檔</a></> : "常看的標的"}{summary && `，${summary.date} 收盤`}</p>
        <ul>
          {quotes.map((s) => (
            <li key={s.symbol}>
              <a href={routeToHash({ name: "stock", symbol: s.symbol })}>
                <span>{s.symbol} {s.name}</span>
                <span className="lookup-change" data-sign={directionOf(s.change)}>{formatSignedPercent(s.change, 2)}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Shares({ finding, pending }: { finding: Finding | null; pending: string }) {
  return (
    <div className="cover-shares">
      <section className="cover-share" data-testid="headline-finding" aria-busy={!finding}>
        <div className="cover-share-head">
          <h2>
            {!finding ? "過度擬合計算中"
              : finding.pboCount === 0 ? "資料不足以判斷"
                : finding.overfit * 2 > finding.pboCount ? "過度擬合的標的過半" : "過度擬合的標的未過半"}
          </h2>
          <span className="cover-share-value">{finding && finding.pboCount > 0 ? share(finding.overfit, finding.pboCount) : pending}</span>
        </div>
        {(!finding || finding.pboCount > 0) && <DotField filled={finding?.overfit ?? 0} total={finding?.pboCount ?? 251} color="var(--state-1)" label={finding ? `${finding.pboCount} 檔中 ${finding.overfit} 檔的回測過度擬合機率達 50%` : "計算中"} />}
        <p className="muted small">
          {finding ? `${finding.n} 檔合計，可判斷的 ${finding.pboCount} 檔中有 ${finding.overfit} 檔的回測過度擬合機率（PBO）達 50%：過去最好的參數，之後多半掉到後段。` : "計算中"}
        </p>
      </section>
      <section className="cover-share" aria-busy={!finding}>
        <div className="cover-share-head">
          <h2>目前處於高波動</h2>
          <span className="cover-share-value">{finding ? share(finding.stressed, finding.n) : pending}</span>
        </div>
        <DotField filled={finding?.stressed ?? 0} total={finding?.n ?? 251} color="var(--state-2)" label={finding ? `${finding.n} 檔中 ${finding.stressed} 檔處於高波動` : "計算中"} />
        <p className="muted small">{finding ? `${finding.n} 檔中有 ${finding.stressed} 檔，模型判定目前屬於波動最大的狀態。` : "計算中"}</p>
      </section>
    </div>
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
        第一次來？照這個順序看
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

export default function Home() {
  useDocumentTitle("");
  const summary = useDataset("summary.json");
  const provenance = useDataset("provenance.json");
  const data = summary.status === "ready" ? summary.data : null;
  const finding = useMemo(() => (data ? homeFinding(data) : null), [data]);
  return (
    <div className="page page-home">
      <Cover finding={finding} pending={summary.status === "loading" ? "…" : "—"} />
      {summary.status === "error" ? <ErrorState error={summary.error} /> : <>
        <Lookup summary={data} />
        <Shares finding={finding} pending="…" />
      </>}
      <Contents />
      <Colophon provenance={provenance.status === "ready" ? provenance.data : null} pending={provenance.status === "loading" ? "…" : "—"} />
    </div>
  );
}
