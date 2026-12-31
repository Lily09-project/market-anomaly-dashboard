import {Month} from "../components/Research";
import type { ReactNode } from "react";
import { useDataset, useDocumentTitle } from "../app/hooks";
import { ChartFrame, Legend, LineChart, StateTimeline } from "../components/charts";
import { pickSymbol, StateChip } from "../components/Common";
import { Icon, type IconName } from "../components/Icon";
import { Answer, PageHead } from "../components/PageHead";
import { SaveImage } from "../components/SaveImage";
import { Gate } from "../components/States";
import { SymbolBar } from "../components/SymbolBar";
import { TwsePanel } from "../components/Twse";
import { formatNumber, formatPercent, formatSignedPercent } from "../lib/format";
import { currentRun, drawdowns, rollingVolatility, statesByDay } from "../lib/market";
import { simpleReturns } from "../lib/rollingRisk";
import { PERIOD_DAYS, routeToHash, type Route } from "../lib/router";
import { DEFAULT_PERIOD, latestEvent, marketStanding, shareBelow, splitText, standingText, stockHeadline, type Standing } from "../lib/stock";
import type { Events, Overview, Provenance, Regimes, Segment } from "../lib/types";
import "./Stock.css";

type StockRoute = Extract<Route, { name: "stock" }>;

/** Clip regime segments (return indexes) to a window that starts at price index `from`. */
function clipSegments(segments: Segment[], from: number): Segment[] {
  return segments
    .map(([s, e, state]) => [s + 1 - from, e + 1 - from, state] as Segment)
    .filter(([, e]) => e >= 0)
    .map(([s, e, state]) => [Math.max(s, 0), e, state] as Segment);
}

/** Every 21st trading day plus the last one: enough rows to read, and the whole series stays in the chart. */
const monthly = (dates: readonly string[]) => dates.map((date, i) => ({ date, i })).filter(({ i }) => i % 21 === 0 || i === dates.length - 1);

const UNITS: Record<Standing["key"], (value: number | null) => string> = {
  pe: (v) => (v === null ? "—" : `${formatNumber(v, 1)} 倍`),
  yield: (v) => (v === null ? "—" : `${formatNumber(v, 2)}%`),
  pb: (v) => (v === null ? "—" : `${formatNumber(v, 2)} 倍`),
  value: (v) => (v === null ? "—" : `${formatNumber(v / 1e8, 1)} 億`),
};

/** The stock's valuation and turnover against every listed stock, one track per measure. */
function StandingPanel({ symbol, name }: { symbol: string; name: string }) {
  const market = useDataset("twse_market.json");
  const rows = market.status === "ready" ? marketStanding(market.data.rows, symbol) : null;
  // The panel only adds context, so it is left out for ETFs, the control series and a day without exchange data.
  if (market.status !== "ready" || !rows) return null;
  return (
    <section className="card" aria-labelledby="standing-title" data-testid="standing">
      <h2 id="standing-title">和全市場的股票比</h2>
      <p className="muted small">
        {market.data.trade_date} 收盤，{market.data.status === "sample" ? "預覽用合成數值，" : ""}和上市股票比較，不含 ETF。標記越靠右，代表數值比越多股票高；高不代表好或壞。
      </p>
      <ul className="standing">
        {rows.map((r) => (
          <li key={r.key}>
            <span className="standing-label">{r.label}</span>
            <strong className="standing-value">{UNITS[r.key](r.value)}</strong>
            <span className="standing-track" aria-hidden="true">{r.below !== null && <i style={{ left: `${r.below * 100}%` }} />}</span>
            <span className="standing-note">
              {r.value === null ? `${name}沒有公布這個數值` : r.below === null ? "沒有其他股票可比較" : standingText(r.below)}
              {r.median !== null && `，中位數 ${UNITS[r.key](r.median)}`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Check({ icon, route, label, title, children }: { icon: IconName; route: Route; label: string; title: string; children?: ReactNode }) {
  return (
    <li>
      <a href={routeToHash(route)}>
        <span className="check-label"><Icon name={icon} size={16} />{label}</span>
        <strong>{title}</strong>
        {children && <span className="check-note">{children}</span>}
      </a>
    </li>
  );
}

function Checks({ overview, regimes, events, symbol }: { overview: Overview; regimes: Regimes; events: Events; symbol: string }) {
  const forecast = useDataset("forecast.json");
  const tested = overview.backtest_summary?.[symbol];
  const regime = regimes.symbols[symbol]!;
  const days = events.symbols[symbol]?.events ?? [];
  const latest = latestEvent(days);
  const outlook = forecast.status === "ready" ? forecast.data.volatility?.tw.rows.find((r) => r.symbol === symbol) : undefined;
  const series = overview.symbols.find((s) => s.symbol === symbol)!;
  const loses = tested && tested.oos_sharpe_stitched < tested.buy_hold_sharpe_oos;
  const expected = regime.expected_days[regime.current.state];
  return (
    <section aria-labelledby="checks-title">
      <h2 id="checks-title">六個角度看 {symbol}</h2>
      <ul className="checks" data-testid="stock-checks">
        <Check icon="backtest" route={{ name: "backtest", symbol }} label="誠實回測"
          title={!tested ? "看均線策略的樣本外成績" : loses ? "均線策略輸給買進持有" : "均線策略沒有輸給買進持有"}>
          {tested && <>樣本外 Sharpe {formatNumber(tested.oos_sharpe_stitched, 2)}，買進持有 {formatNumber(tested.buy_hold_sharpe_oos, 2)}。過度擬合機率{tested.pbo === null ? "資料不足以判斷" : ` ${formatPercent(tested.pbo, 0)}`}。</>}
        </Check>
        <Check icon="forecast" route={{ name: "forecast", symbol }} label="風險預測"
          title={outlook ? `接下來五天，每天約波動 ${formatPercent(outlook.volatility, 2)}` : forecast.status === "loading" ? "載入預測中…" : "這檔目前沒有波動預測"}>
          {outlook && "這是波動大小，不是漲跌方向。"}
        </Check>
        <Check icon="regimes" route={{ name: "regimes", symbol }} label="市場狀態"
          title={expected === undefined ? "看市場狀態怎麼切換" : `${regime.labels[regime.current.state]}狀態平均持續 ${formatNumber(expected, 0)} 日`}>
          這段歷史有 {formatPercent(regime.share[regime.current.state], 0)} 的交易日屬於這種狀態。
        </Check>
        <Check icon="events" route={{ name: "events", symbol, date: latest?.date }} label="異常事件"
          title={latest ? `共 ${days.length} 次異常日，最近在 ${latest.date}` : "沒有偵測到異常日"}>
          {latest && `當天 ${formatSignedPercent(latest.return)}。`}
        </Check>
        <Check icon="risk" route={{ name: "risk", symbol }} label="風險變化" title={`最深曾從高點跌 ${formatPercent(Math.abs(series.max_drawdown))}`}>
          看波動、回撤，以及多久才漲回來。
        </Check>
        <Check icon="stress" route={{ name: "stress", symbol }} label="壓力測試" title="模擬接下來 60 個交易日">
          用過去的日報酬重組出可能的路徑，看壞情況會虧多少。
        </Check>
      </ul>
      <p className="checks-more">
        <a className="btn" href={routeToHash({ name: "bought", symbol })}>如果當時買了，現在值多少？</a>
        <a className="btn" href={routeToHash({ name: "compare", symbol })}>和其他標的比較</a>
        <a className="btn" href={routeToHash({ name: "lab", symbol })}>自己試一組均線</a>
      </p>
    </section>
  );
}

function StockView({ overview, regimes, events, provenance, route }: { overview: Overview; regimes: Regimes; events: Events; provenance: Provenance; route: StockRoute }) {
  const symbol = pickSymbol(overview, route.symbol);
  const period = route.period ?? DEFAULT_PERIOD;
  const series = overview.symbols.find((s) => s.symbol === symbol)!;
  const regime = regimes.symbols[symbol]!;
  const days = PERIOD_DAYS[period];
  const from = days === null ? 0 : Math.max(overview.dates.length - days, 0);
  const dates = overview.dates.slice(from);
  const close = series.close.slice(from);
  // Price-aligned: the first price has no return, so it has no volatility either.
  const volatility = [null, ...rollingVolatility(simpleReturns(series.close))].slice(from);
  const stripes = clipSegments(regime.segments, from);
  const returnDays = series.close.length - 1;
  const daysInState = statesByDay(regime.segments, returnDays);
  const streak = currentRun(regime.current, regime.segments, returnDays);
  const split = provenance.price_basis?.splits.find((s) => s.symbol === symbol && s.effective_date <= (overview.dates.at(-1) ?? ""));
  const pool = overview.symbols.filter((s) => !s.is_control);
  const calmer = series.is_control ? null : shareBelow(pool.map((s) => s.vol_annual), series.vol_annual);
  const legend = <Legend items={[{ key: "close", label: "收盤價", tone: 0 }, ...regime.labels.map((label, state) => ({ key: label, label, state }))]} />;
  const chart = (
    <>
      <LineChart series={[{ key: "close", label: "收盤價", values: close, tone: 0 }]} labels={dates} format={(v) => formatNumber(v, 0)} valueFormat={(v) => formatNumber(v, 2)} height={300} />
      <StateTimeline rowHeight={16} left={52} length={dates.length - 1} labels={regime.labels} rows={[{ key: "hmm", label: "狀態", segments: stripes }]} />
    </>
  );

  return (
    <div className="answer-first">
      <Answer title={stockHeadline(close, period)} testId="stock-headline">
        {dates[0]} 至 {dates.at(-1)}。模型判定目前是{regime.labels[regime.current.state]}狀態，已持續 {streak} 個交易日。
      </Answer>
      <section className="card" aria-label="多期報酬">
        <h2>不同期間的收盤價變化</h2>
        <p className="muted small">以 {overview.dates.at(-1)} 為終點，依本站價格口徑計算，未扣交易成本。</p>
        <dl className="row">{[5, 20, 60, 120, 252].map(length => {
          const start = series.close.at(-length - 1), end = series.close.at(-1);
          return <div key={length}><dt>{length} 個交易日</dt>
            <dd>{start != null && start > 0 && end != null ? formatSignedPercent(end / start - 1, 2) : "資料不足"}</dd>
          </div>;
        })}</dl>
      </section>
      {series.is_control && (
        <p className="notice" data-testid="control-notice">
          這是<strong>隨機漫步對照組</strong>：報酬是獨立的雜訊、平均為零。它在這裡是為了檢查方法——任何在這條曲線上「找到」的規律都是假象。
        </p>
      )}
      <section className="card is-hero">
        <ChartFrame
          title={`${symbol} ${series.name} 收盤價與市場狀態`}
          summary={`${dates[0]} 至 ${dates.at(-1)}，收盤價從 ${formatNumber(close[0], 2)} 到 ${formatNumber(close.at(-1), 2)}。價格下方的色帶是 HMM 判定的狀態：${regime.labels.map((l, i) => `${l} 占 ${formatPercent(regime.share[i], 0)}`).join("、")}。`}
          table={
            <table data-testid="price-table">
              <thead><tr><th scope="col">日期</th><th scope="col" className="num">收盤</th><th scope="col">狀態</th></tr></thead>
              <tbody>
                {monthly(dates).map(({ date, i }) => {
                  const state = daysInState[from + i - 1];
                  return (
                    <tr key={date}>
                      <th scope="row">{date}</th>
                      <td className="num">{formatNumber(close[i], 2)}</td>
                      <td>{state !== undefined && state >= 0 ? regime.labels[state] : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          }
        >
          {chart}
        </ChartFrame>
        {legend}
        <p className="chart-note">
          怎麼看：線是收盤價（元），下方色帶是模型每天判定的狀態，顏色換了就代表狀態切換。
          {split && <> {splitText(split)}</>}
        </p>
        <SaveImage chart={<>{chart}{legend}</>} card={{
          file: `stock-${symbol}`,
          kicker: `${symbol} ${series.name} · ${dates[0]} 至 ${dates.at(-1)}`,
          title: stockHeadline(close, period),
          figures: [
            { label: "收盤價", value: `${formatNumber(close.at(-1), 2)} 元` },
            { label: "期間價格報酬", value: formatSignedPercent(close.at(-1)! / close[0]! - 1) },
            { label: "期間最大回撤", value: formatPercent(Math.min(...drawdowns(close))) },
            { label: "模型判定的狀態", value: `${regime.labels[regime.current.state]}，已 ${streak} 個交易日` },
          ],
          chartTitle: "收盤價與市場狀態",
          note: "歷史資料，不是即時報價，不含股息，不構成投資建議。",
        }} />
      </section>
      <dl className="facts" aria-label={`${symbol} 摘要`}>
        <div className="kpi">
          <dt>目前市場狀態</dt>
          <dd>
            <StateChip state={regime.current.state} labels={regime.labels} />
            <span className="kpi-note" data-testid="current-state">機率 {formatPercent(regime.current.probability, 0)}，已持續 {streak} 個交易日</span>
          </dd>
        </div>
        <div className="kpi">
          <dt>期間價格報酬</dt>
          <dd>
            <span className="kpi-value" data-testid="total-return">{formatSignedPercent(close.at(-1)! / close[0]! - 1)}</span>
            <span className="kpi-note">{dates[0]} 起，不含股息</span>
          </dd>
        </div>
        <div className="kpi">
          <dt>最大回撤（此期間）</dt>
          <dd>
            <span className="kpi-value">{formatPercent(Math.min(...drawdowns(close)))}</span>
            <span className="kpi-note">單日 VaR 95% {formatPercent(series.var95_daily, 2)}、CVaR {formatPercent(series.cvar95_daily, 2)}（全期）</span>
          </dd>
        </div>
        <div className="kpi">
          <dt>年化波動（全期）</dt>
          <dd>
            <span className="kpi-value">{formatPercent(series.vol_annual)}</span>
            {calmer !== null && <span className="kpi-note">比本站 {formatPercent(calmer, 0)} 的標的大</span>}
          </dd>
        </div>
      </dl>
      <TwsePanel symbol={symbol} isControl={series.is_control} />
      <StandingPanel symbol={symbol} name={series.name} />
      <Month key={symbol} dates={overview.dates} close={series.close} events={events.symbols[symbol]?.events??[]}/>
      <Checks overview={overview} regimes={regimes} events={events} symbol={symbol} />
      <details className="card">
        <summary>看 20 日波動走勢</summary>
        <ChartFrame
          title="20 日滾動年化波動率"
          summary={`最新 ${formatPercent(volatility.at(-1) ?? null, 0)}；高波動狀態期間明顯升高。`}
          table={
            <table>
              <thead><tr><th scope="col">日期</th><th scope="col" className="num">年化波動</th></tr></thead>
              <tbody>{monthly(dates).map(({ date, i }) => <tr key={date}><th scope="row">{date}</th><td className="num">{formatPercent(volatility[i] ?? null, 1)}</td></tr>)}</tbody>
            </table>
          }
        >
          <LineChart series={[{ key: "vol", label: "波動率", values: volatility, tone: 0 }]} labels={dates} stripes={stripes} format={(v) => formatPercent(v, 0)} valueFormat={(v) => formatPercent(v, 1)} height={180} />
        </ChartFrame>
      </details>
    </div>
  );
}

export default function Stock({ route }: { route: StockRoute }) {
  useDocumentTitle("個股總覽");
  const overview = useDataset("overview.json");
  const regimes = useDataset("regimes.json");
  const events = useDataset("events.json");
  const provenance = useDataset("provenance.json");
  return (
    <div className="page">
      <PageHead title="個股總覽">選一檔標的，在一頁看完走勢、風險、估值和策略檢驗。</PageHead>
      <SymbolBar route={route} />
      <Gate<[Overview, Regimes, Events, Provenance]> states={[overview, regimes, events, provenance]}>
        {(o, r, e, p) => <StockView overview={o} regimes={r} events={e} provenance={p} route={route} />}
      </Gate>
    </div>
  );
}
