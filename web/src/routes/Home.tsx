import type { CSSProperties } from "react";
import { useDataset, useDocumentTitle } from "../app/hooks";
import { ChartFrame, Legend, LineChart } from "../components/charts";
import { pickSymbol, StateChip } from "../components/Common";
import { Gate } from "../components/States";
import { Icon } from "../components/Icon";
import { SymbolBar } from "../components/SymbolBar";
import { TwsePanel } from "../components/Twse";
import { formatNumber, formatPercent, formatSignedPercent } from "../lib/format";
import { drawdowns, mostVolatileState, rollingVolatility, statesByDay } from "../lib/market";
import { PERIOD_DAYS, routeToHash, type Route } from "../lib/router";
import { logReturns } from "../lib/stress";
import type { Backtest, BacktestSummary, Events, Overview, Provenance, Regimes, Segment } from "../lib/types";
import "./Home.css";

type HomeRoute = Extract<Route, { name: "home" }>;

/** Clip regime segments (return indexes) to a window that starts at price index `from`. */
function clipSegments(segments: Segment[], from: number): Segment[] {
  return segments
    .map(([s, e, state]) => [s + 1 - from, e + 1 - from, state] as Segment)
    .filter(([, e]) => e >= 0)
    .map(([s, e, state]) => [Math.max(s, 0), e, state] as Segment);
}

const JOURNEY: { name: "regimes" | "events" | "backtest" | "stress"; label: string; question: string }[] = [
  { name: "regimes", label: "市場狀態", question: "現在處於哪一種狀態？" },
  { name: "events", label: "異常事件", question: "大漲大跌之後，報酬可以預測嗎？" },
  { name: "backtest", label: "誠實回測", question: "漂亮的回測，是實力還是運氣？" },
  { name: "stress", label: "壓力測試", question: "接下來 60 天，壞情況會虧多少？" },
];

interface Finding {
  n: number;
  pboCount: number;
  overfit: number;
  losing: number;
  stressed: number;
}

/** Cross-symbol headline computed from the loaded results; the control series is excluded. */
function computeFinding(overview: Overview, regimes: Regimes, backtest: Record<string, BacktestSummary>): Finding | null {
  const symbols = overview.symbols.filter((s) => !s.is_control && backtest[s.symbol] && regimes.symbols[s.symbol]).map((s) => s.symbol);
  const n = symbols.length;
  if (n === 0) return null;
  const pboValues = symbols.flatMap((s) => {
    const pbo = backtest[s]!.pbo;
    return pbo == null ? [] : [pbo];
  });
  return {
    n,
    pboCount: pboValues.length,
    overfit: pboValues.filter((pbo) => pbo >= 0.5).length,
    losing: symbols.filter((s) => backtest[s]!.oos_sharpe_stitched < backtest[s]!.buy_hold_sharpe_oos).length,
    stressed: symbols.filter((s) => {
      const r = regimes.symbols[s]!;
      return r.current.state === mostVolatileState(r.vol_annual);
    }).length,
  };
}

function compactBacktest(backtest: Backtest): Record<string, BacktestSummary> {
  return Object.fromEntries(Object.entries(backtest.symbols).map(([symbol, result]) => [
    symbol,
    {
      pbo: result.pbo,
      oos_sharpe_stitched: result.oos_sharpe_stitched,
      buy_hold_sharpe_oos: result.buy_hold_sharpe_oos,
      best_full_sharpe: result.full_sharpe[result.best_full]!,
    },
  ]));
}

const FIGURES: { key: keyof Omit<Finding, "n" | "pboCount">; label: string }[] = [
  { key: "overfit", label: "回測過度擬合機率（PBO）≥ 50%" },
  { key: "losing", label: "均線策略樣本外 Sharpe 不如買進持有" },
  { key: "stressed", label: "目前處於高波動狀態" },
];

/** The fill shows the same proportion as the visible count. */
function Meter({ filled, n }: { filled: number; n: number }) {
  if (n <= 0) return null;
  return <span className="meter" aria-hidden="true" style={{ "--share": `${100 * filled / n}%` } as CSSProperties} />;
}

/**
 * The report cover. Title and lede are static so they paint at once; the
 * computed finding and the data colophon keep their size while loading (no CLS).
 */
function Cover({ finding, provenance, analysed, ready }: { finding: Finding | null; provenance: Provenance | null; analysed: number | null; ready: boolean }) {
  const pending = ready ? "—" : "…";
  const source = provenance ? (provenance.is_simulated ? "測試用合成資料" : provenance.provider === "finmind" ? "FinMind 臺股日行情" : "市場日資料") : pending;
  return (
    <header className="cover">
      <div className="cover-rule">
        <span>研究報告 · 臺股市場狀態與回測檢驗</span>
        <span className="cover-rule-date">
          {provenance ? <>截至 <time dateTime={provenance.range.end}>{provenance.range.end}</time></> : "資料載入中"}
          {analysed !== null && ` · 分析 ${analysed.toLocaleString("zh-TW")} 檔`}
        </span>
      </div>

      <div className="cover-body">
        <div className="cover-copy">
          <p className="eyebrow">市場狀態實驗室 · 研究用途，非投資建議</p>
          <h1 className="cover-title">
            漂亮的回測，
            <span className="cover-title-em">經得起檢驗嗎？</span>
          </h1>
          <p className="lede">
            用臺股日行情辨識市場狀態、追蹤異常日，並檢驗策略在樣本外的表現。
          </p>
        </div>

        <aside className="cover-finding" aria-labelledby="headline-title" data-testid="headline-finding" aria-busy={!finding}>
          <p className="cover-kicker">
            核心發現 · <span className="cover-count">{finding ? finding.n : pending}</span> 檔合計
          </p>
          <h2 id="headline-title" className="cover-verdict">
            {!finding ? "核心發現計算中"
              : finding.pboCount === 0 ? "資料不足以判斷"
                : finding.overfit * 2 > finding.pboCount ? "過半標的有過擬合風險" : "過度擬合未過半數"}
          </h2>
          <dl className="cover-figures">
            {FIGURES.map((f) => (
              <div key={f.key} className={f.key === "overfit" ? "cover-primary-figure" : undefined}>
                <dt>{f.label}</dt>
                <dd>
                  {/* Remounted when the data arrives: proportional figures differ in width from the
                      placeholder, and a fresh node is an insertion, not a layout shift. */}
                  <span className="cover-number" key={finding ? "value" : "pending"}>

                    {f.key === "overfit" && finding?.pboCount === 0 ? "—" : (
                      <>
                        <strong>{finding ? finding[f.key] : pending}</strong>
                        <span className="cover-denominator"> / {(f.key === "overfit" ? finding?.pboCount : finding?.n) ?? pending} 檔</span>
                      </>
                    )}
                  </span>
                  {finding && (
                    <Meter filled={finding[f.key]} n={f.key === "overfit" ? finding.pboCount : finding.n} />
                  )}

                </dd>
              </div>
            ))}
          </dl>
          <div className="cover-actions">
            <a className="cover-link" href={routeToHash({ name: "backtest" })}>
              看回測如何被檢驗 →
            </a>
            <a className="cover-link" href={routeToHash({ name: "market" })}>
              看全市場報價 →
            </a>
          </div>
        </aside>
      </div>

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
    </header>
  );
}

function Contents({ symbol }: { symbol: string | undefined }) {
  return (
    <nav className="contents" aria-labelledby="journey-title">
      <h2 id="journey-title" className="contents-title">
        第一次來？照這個順序看
      </h2>
      <ol>
        {JOURNEY.map((step, i) => (
          <li key={step.name}>
            <a href={routeToHash({ name: step.name, symbol })}>
              <span className="contents-step" aria-hidden="true">
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="contents-text">
                <strong>
                  <Icon name={step.name} size={16} className="contents-icon" />
                  {step.label}
                </strong>
                <span>{step.question}</span>
              </span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Dashboard({ overview, regimes, backtest, events, provenance, route }: { overview: Overview; regimes: Regimes; backtest: Record<string, BacktestSummary>; events: Events; provenance: Provenance; route: HomeRoute }) {
  const symbol = pickSymbol(overview, route.symbol);
  const period = route.period ?? "all";
  const series = overview.symbols.find((s) => s.symbol === symbol)!;
  const regime = regimes.symbols[symbol]!;
  const bt = backtest[symbol]!;
  const days = PERIOD_DAYS[period];
  const from = days === null ? 0 : Math.max(overview.dates.length - days, 0);
  const dates = overview.dates.slice(from);
  const close = series.close.slice(from);
  const returns = logReturns(series.close);
  // Price-aligned: the first price has no return, so it has no volatility either.
  const vol = [null, ...rollingVolatility(returns)].slice(from);
  const dd = drawdowns(close);
  const stripes = clipSegments(regime.segments, from);
  const daysInState = statesByDay(regime.segments, returns.length);
  // Older exports lack `days`; fall back to the trailing run on the Viterbi path.
  let streak = regime.current.days ?? 0;
  if (regime.current.days === undefined) for (let i = daysInState.length - 1; i >= 0 && daysInState[i] === regime.current.state; i -= 1) streak += 1;
  const negative = events.study.negative;
  const reboundIndex = negative.post_offsets.indexOf(3);
  const split = provenance.price_basis?.splits.find((s) => s.symbol === symbol && s.effective_date <= (overview.dates.at(-1) ?? ""));

  return (
    <div className="analysis">
      <div className="analysis-rail">
        {series.is_control && (
          <p className="notice is-lead" data-testid="control-notice">
            這是<strong>隨機漫步對照組</strong>：報酬是獨立的雜訊、平均為零。它在這裡是為了檢查方法——任何在這條曲線上「找到」的規律都是假象。
          </p>
        )}
        <section className="card is-lead" aria-label={`${symbol} 摘要`}>
          <dl className="readout">
            <div>
              <dt>目前市場狀態</dt>
              <dd>
                <StateChip state={regime.current.state} labels={regime.labels} />
                <span className="muted small" data-testid="current-state">
                  機率 {formatPercent(regime.current.probability, 0)}，已持續 {streak} 個交易日
                </span>
              </dd>
            </div>
            <div>
              <dt>期間價格報酬</dt>
              <dd>
                <span className="stat-value" data-testid="total-return">
                  {formatSignedPercent(close.at(-1)! / close[0]! - 1)}
                </span>
                <span className="muted small">
                  {dates[0]} 起，年化波動 {formatPercent(series.vol_annual, 0)}（全期）
                </span>
              </dd>
            </div>
            <div>
              <dt>最大回撤（此期間）</dt>
              <dd>
                <span className="stat-value">{formatPercent(Math.min(...dd))}</span>
                <span className="muted small">
                  單日 VaR 95% {formatPercent(series.var95_daily, 2)}、CVaR {formatPercent(series.cvar95_daily, 2)}（全期）
                </span>
              </dd>
            </div>
          </dl>
        </section>
        <section className="card guide" aria-labelledby="guide-title">
          <h2 id="guide-title">這個標的的研究結論</h2>
          <ul className="findings">
            <li>
              <a href={routeToHash({ name: "compare", symbol })}>比較此標的</a> · <a href={routeToHash({ name: "regimes", symbol })}>市場狀態</a>：
              {regime.accuracy !== null ? (
                <>與合成資料的真實狀態比對，準確率 <strong>{formatPercent(regime.accuracy, 0)}</strong>。</>
              ) : regime.bic_choice === 1 ? (
                <>BIC 選擇 <strong>1 個狀態</strong>——沒有證據顯示存在不同狀態。</>
              ) : (
                <>BIC 選擇 {regime.bic_choice} 個狀態。</>
              )}
            </li>
            <li>
              <a href={routeToHash({ name: "backtest", symbol })}>誠實回測</a>：均線策略的回測過度擬合機率 <strong>{bt.pbo == null ? "資料不足以判斷" : formatPercent(bt.pbo, 0)}</strong>，walk-forward 樣本外 Sharpe{" "}
              <strong>{formatNumber(bt.oos_sharpe_stitched, 2)}</strong>（全期最高 Sharpe {formatNumber(bt.best_full_sharpe, 2)}）。
            </li>
            <li>
              <a href={routeToHash({ name: "events", symbol })}>異常事件</a>：所有標的合計，負向衝擊後 3 日平均累積異常報酬{" "}
              <strong>{formatSignedPercent(negative.post_car[reboundIndex] ?? null)}</strong>（95% 區間 {formatSignedPercent(negative.post_low[reboundIndex] ?? null)}～
              {formatSignedPercent(negative.post_high[reboundIndex] ?? null)}）。
            </li>
            <li>
              <a href={routeToHash({ name: "stress", symbol })}>壓力測試</a>：在瀏覽器裡用區塊 bootstrap 模擬未來 60 個交易日的可能路徑。
            </li>
          </ul>
        </section>
      </div>

      <div className="analysis-main">
        <section className="card is-hero">
          <ChartFrame
            title={`${symbol} ${series.name} 收盤價與市場狀態`}
            summary={`${dates[0]} 至 ${dates.at(-1)}，收盤價從 ${formatNumber(close[0], 2)} 到 ${formatNumber(close.at(-1), 2)}。背景色帶是 HMM 判定的狀態：${regime.labels.map((l, i) => `${l} 占 ${formatPercent(regime.share[i], 0)}`).join("、")}。`}
            table={
              <table data-testid="price-table">
                <thead>
                  <tr>
                    <th scope="col">日期</th>
                    <th scope="col">收盤</th>
                    <th scope="col">狀態</th>
                  </tr>
                </thead>
                <tbody>
                  {dates
                    .map((d, i) => ({ d, i }))
                    .filter(({ i }) => i % 21 === 0 || i === dates.length - 1)
                    .map(({ d, i }) => {
                      const state = daysInState[from + i - 1];
                      return (
                        <tr key={d}>
                          <th scope="row">{d}</th>
                          <td className="num">{formatNumber(close[i], 2)}</td>
                          <td>{state !== undefined && state >= 0 ? regime.labels[state] : "—"}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            }
          >
            <LineChart series={[{ key: "close", label: "收盤價", values: close, tone: 0 }]} labels={dates} stripes={stripes} format={(v) => formatNumber(v, 0)} valueFormat={(v) => formatNumber(v, 2)} height={320} />
          </ChartFrame>
          <Legend items={[{ key: "close", label: "收盤價", tone: 0 }, ...regime.labels.map((label, state) => ({ key: label, label, state }))]} />
          <p className="chart-note">
            怎麼看：線是收盤價（元），背景顏色是模型每天判定的狀態，顏色換了就代表狀態切換。
            {split && <> 價格已依官方公告還原 {split.effective_date} 的 1 拆 {split.new_units_per_old} 分割。</>}
          </p>
        </section>
        <section className="card">
          <ChartFrame
            title="20 日滾動年化波動率"
            summary={`最新 ${formatPercent(vol.at(-1) ?? null, 0)}；高波動狀態期間明顯升高。`}
            table={
              <table>
                <thead>
                  <tr>
                    <th scope="col">日期</th>
                    <th scope="col">年化波動</th>
                  </tr>
                </thead>
                <tbody>
                  {dates
                    .map((d, i) => ({ d, i }))
                    .filter(({ i }) => i % 21 === 0)
                    .map(({ d, i }) => (
                      <tr key={d}>
                        <th scope="row">{d}</th>
                        <td className="num">{formatPercent(vol[i] ?? null, 1)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            }
          >
            <LineChart series={[{ key: "vol", label: "波動率", values: vol, tone: 0 }]} labels={dates} stripes={stripes} format={(v) => formatPercent(v, 0)} valueFormat={(v) => formatPercent(v, 1)} height={180} />
          </ChartFrame>
        </section>
      </div>
    </div>
  );
}

export default function Home({ route }: { route: HomeRoute }) {
  useDocumentTitle("");
  const overview = useDataset("overview.json");
  const regimes = useDataset("regimes.json");
  const summary = overview.status === "ready" ? overview.data.backtest_summary : undefined;
  const legacyBacktest = useDataset<"backtest.json">(overview.status === "ready" && !summary ? "backtest.json" : null);
  const backtest = summary ? { status: "ready", data: summary } as const
    : legacyBacktest.status === "ready" ? { status: "ready", data: compactBacktest(legacyBacktest.data) } as const : legacyBacktest;
  const events = useDataset("events.json");
  const provenance = useDataset("provenance.json");
  const finding =
    overview.status === "ready" && regimes.status === "ready" && backtest.status === "ready" ? computeFinding(overview.data, regimes.data, backtest.data) : null;
  const settled = [overview, regimes, backtest, provenance].every((s) => s.status !== "loading");
  const analysed = overview.status === "ready" ? overview.data.symbols.filter((s) => !s.is_control).length : null;
  const symbol = overview.status === "ready" ? pickSymbol(overview.data, route.symbol) : route.symbol;
  return (
    <div className="page page-home">
      <Cover finding={finding} provenance={provenance.status === "ready" ? provenance.data : null} analysed={analysed} ready={settled} />
      <Contents symbol={symbol} />
      <SymbolBar route={route} />
      <Gate<[Overview, Regimes, Record<string, BacktestSummary>, Events, Provenance]> states={[overview, regimes, backtest, events, provenance]}>
        {(o, r, b, e, p) => {
          const selected = o.symbols.find((item) => item.symbol === pickSymbol(o, route.symbol));
          return (
            <>
              <Dashboard overview={o} regimes={r} backtest={b} events={e} provenance={p} route={route} />
              {selected && <TwsePanel symbol={selected.symbol} isControl={selected.is_control} />}
            </>
          );
        }}
      </Gate>
    </div>
  );
}
