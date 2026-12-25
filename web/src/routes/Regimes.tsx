import type { CSSProperties } from "react";
import { useDataset, useDocumentTitle } from "../app/hooks";
import { ChartFrame, Legend, LineChart, StateTimeline } from "../components/charts";
import { pickSymbol, StateChip } from "../components/Common";
import { Answer, PageHead } from "../components/PageHead";
import { ScrollRegion } from "../components/ScrollRegion";
import { Gate } from "../components/States";
import { SymbolBar } from "../components/SymbolBar";
import { formatNumber, formatPercent, formatSignedPercent } from "../lib/format";
import { currentRun, mostVolatileState } from "../lib/market";
import type { Route } from "../lib/router";
import type { Overview, Regimes } from "../lib/types";
import "./Regimes.css";

type RegimesRoute = Extract<Route, { name: "regimes" }>;

function RegimeView({ overview, regimes, route }: { overview: Overview; regimes: Regimes; route: RegimesRoute }) {
  const symbol = pickSymbol(overview, route.symbol);
  const regime = regimes.symbols[symbol]!;
  const labels = regime.labels;
  const length = overview.dates.length - 1;
  const ll = regime.log_likelihood;
  const noRegimes = regime.bic_choice === 1;
  const hot = mostVolatileState(regime.vol_annual);
  const calm = regime.vol_annual.reduce((best, v, i) => (v < (regime.vol_annual[best] ?? Infinity) ? i : best), 0);
  const calmVol = regime.vol_annual[calm] ?? 0;
  const volRatio = calmVol > 0 ? (regime.vol_annual[hot] ?? 0) / calmVol : null;
  const pathEnd = regime.segments.at(-1)?.[2];
  const close = overview.symbols.find((s) => s.symbol === symbol)!.close;
  const run = currentRun(regime.current, regime.segments, length);

  return (
    <div className="answer-first">
        <Answer title={noRegimes ? `資料看不出不同狀態，模型暫列為${labels[regime.current.state]}` : `現在是${labels[regime.current.state]}，已經 ${run} 個交易日`}>
          模型有 {formatPercent(regime.current.probability, 0)} 的把握。這種狀態預期持續 {formatNumber(regime.expected_days[regime.current.state], 0)} 日
          {run > regime.expected_days[regime.current.state]! ? "，這次已經超過" : ""}。
        </Answer>
        {noRegimes && (
          <p className="notice is-lead" data-testid="no-regime-notice">
            BIC 在 1、2、3 個狀態中選擇了 <strong>1 個</strong>：這條序列沒有證據顯示存在不同狀態。下面仍顯示 3 狀態模型供比較，不代表資料支持三種不同狀態。
          </p>
        )}
        <dl className="facts" aria-label="重點數字">
          <div className="kpi">
            <dt>目前最可能的狀態</dt>
            <dd>
              <StateChip state={regime.current.state} labels={labels} />
              <span className="kpi-note">後驗機率 {formatPercent(regime.current.probability, 0)}</span>
            </dd>
          </div>
          <div className="kpi">
            <dt>已持續</dt>
            <dd>
              <span className="kpi-value" data-testid="current-run">{run}<small> 個交易日</small></span>
              <span className="kpi-note">此狀態預期持續 {formatNumber(regime.expected_days[regime.current.state], 0)} 日</span>
            </dd>
          </div>
          <div className="kpi">
            <dt>{labels[hot]}的年化波動</dt>
            <dd>
              <span className="kpi-value">{formatPercent(regime.vol_annual[hot])}</span>
              <span className="kpi-note">{volRatio !== null && hot !== calm ? `是${labels[calm]}（${formatPercent(calmVol)}）的 ${formatNumber(volRatio, 1)} 倍` : "各狀態波動相近"}</span>
            </dd>
          </div>
          <div className="kpi">
            <dt>BIC 建議的狀態數</dt>
            <dd>
              <span className="kpi-value">{regime.bic_choice}</span>
              <span className="kpi-note">色帶固定用 3 狀態，方便跨標的比較</span>
            </dd>
          </div>
        </dl>

        <section className="card is-hero">
          <ChartFrame
            title={regime.truth_segments ? `${symbol} 收盤價、模型判定與真實狀態` : `${symbol} 收盤價與模型判定的狀態`}
            summary={
              regime.accuracy !== null
                ? `標籤對齊後，模型與真實狀態一致的交易日比例為 ${formatPercent(regime.accuracy, 1)}。`
                : `共 ${regime.segments.length} 段狀態；目前為 ${labels[regime.current.state]}。`
            }
            table={
              <table data-testid="segments-table">
                <thead>
                  <tr>
                    <th scope="col">起</th>
                    <th scope="col">迄</th>
                    <th scope="col">狀態</th>
                    <th scope="col" className="num">天數</th>
                  </tr>
                </thead>
                <tbody>
                  {regime.segments.map(([start, end, state]) => (
                    <tr key={start}>
                      <th scope="row">{overview.dates[start + 1]}</th>
                      <td>{overview.dates[end + 1]}</td>
                      <td>{labels[state]}</td>
                      <td className="num">{end - start + 1}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
          >
            <LineChart series={[{ key: "close", label: "收盤價", values: close, tone: 0 }]} labels={overview.dates} format={(v) => formatNumber(v, 0)} valueFormat={(v) => formatNumber(v, 2)} height={220} />
            <StateTimeline
              rowHeight={16}
              left={52}
              length={length}
              labels={labels}
              rows={[
                { key: "hmm", label: "模型", segments: regime.segments },
                ...(regime.truth_segments ? [{ key: "truth", label: "真實", segments: regime.truth_segments }] : []),
              ]}
            />
          </ChartFrame>
          <Legend items={labels.map((label, state) => ({ key: label, label, state }))} />
          {pathEnd !== undefined && pathEnd !== regime.current.state && (
            <p className="muted small" data-testid="path-end-note">
              色帶是整段期間最可能的狀態序列（Viterbi），最後一段是{labels[pathEnd]}；「目前狀態」則看最新一天各狀態的機率，最可能是{labels[regime.current.state]}。兩種判定回答不同問題，所以可能不一致。
            </p>
          )}
          {regime.accuracy !== null && (
            <p className="callout">
              還原準確率 <strong data-testid="accuracy">{formatPercent(regime.accuracy, 1)}</strong>（驗收門檻 80%）。估計前先排除了 {regime.excluded_jump_days} 個跳空日：跳空另外在「異常事件」研究，否則模型會把它們當成第四種狀態。
            </p>
          )}
        </section>
        <section className="state-grid" aria-label="各狀態特徵">
          {labels.map((label, state) => (
            <div className="card state-card" data-state={state} data-current={state === regime.current.state || undefined} key={label} data-testid="state-card">
              <div className="state-card-head">
                <StateChip state={state} labels={labels} />
                {state === regime.current.state && <span className="tag" data-tone="info">目前</span>}
              </div>
              <div className="state-card-vol">
                <span className="kpi-note">年化波動</span>
                <span className="kpi-value">{formatPercent(regime.vol_annual[state])}</span>
              </div>
              <dl className="mini-dl">
                <div>
                  <dt>年化平均報酬</dt>
                  <dd>{formatSignedPercent(regime.means_annual[state])}</dd>
                </div>
                <div>
                  <dt>預期持續</dt>
                  <dd>{formatNumber(regime.expected_days[state], 0)} 日</dd>
                </div>
                <div>
                  <dt>時間占比</dt>
                  <dd>{formatPercent(regime.share[state], 0)}</dd>
                </div>
              </dl>
            </div>
          ))}
        </section>
        <section className="main-pair">
          <div className="card">
            <h2>轉移矩陣</h2>
            <p className="muted small">每一列是「今天的狀態」，每一欄是「明天的狀態」；對角線越接近 100%，狀態越持久。每列加總為 100%。</p>
            <ScrollRegion label="狀態轉移機率">
              <table className="matrix" data-testid="transition-table">
                <thead>
                  <tr>
                    <th scope="col">今天 \ 明天</th>
                    {labels.map((l) => (
                      <th scope="col" key={l}>
                        {l}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {regime.transition.map((row, i) => (
                    <tr key={labels[i]}>
                      <th scope="row">{labels[i]}</th>
                      {row.map((p, j) => (
                        <td key={j} className="num" style={{ "--p": p } as CSSProperties} data-diagonal={i === j} data-state={i === j ? i : undefined}>
                          {formatPercent(p, 1)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollRegion>
            {regime.confusion && (
              <>
                <h3>混淆矩陣（天數）</h3>
                <ScrollRegion label="真實狀態與模型判定的混淆矩陣">
                  <table className="matrix" data-testid="confusion-table">
                    <thead>
                      <tr>
                        <th scope="col">真實 \ 模型</th>
                        {labels.map((l) => (
                          <th scope="col" key={l}>
                            {l}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {regime.confusion.map((row, i) => (
                        <tr key={labels[i]}>
                          <th scope="row">{labels[i]}</th>
                          {row.map((n, j) => (
                            <td key={j} className="num" data-diagonal={i === j}>
                              {n}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollRegion>
              </>
            )}
          </div>
          <div className="card">
            <h2>要用幾個狀態？</h2>
            <ScrollRegion label="BIC 模型選擇">
              <table data-testid="bic-table">
                <thead>
                  <tr>
                    <th scope="col">狀態數</th>
                    <th scope="col" className="num">BIC（越低越好）</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(regime.bic).map(([k, v]) => (
                    <tr key={k} aria-current={Number(k) === regime.bic_choice ? "true" : undefined}>
                      <th scope="row">
                        {k} {Number(k) === regime.bic_choice && <span className="tag" data-tone="info">BIC 選擇</span>}
                      </th>
                      <td className="num">{formatNumber(v, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollRegion>
            <p className="muted small">
              {regime.truth_segments && regime.bic_choice === 2
                ? "BIC 偏好 2 個狀態；這份合成資料設定為 3 個狀態，可用已知答案比較模型。"
                : `BIC 選擇 ${regime.bic_choice} 個狀態。以上色帶使用全期間擬合的 3 狀態模型供回顧性比較，不是即時交易訊號。`}
            </p>
          </div>
        </section>
        <details className="card method">
          <summary>方法：Baum-Welch 估計、Viterbi 解碼與 EM 收斂</summary>
          <ChartFrame
            title="EM 疊代的對數概似"
            summary={`從 ${formatNumber(ll[0], 1)} 單調上升到 ${formatNumber(ll.at(-1), 1)}，共 ${ll.length - 1} 次疊代。`}
            table={
              <table>
                <thead>
                  <tr>
                    <th scope="col">疊代</th>
                    <th scope="col">對數概似</th>
                  </tr>
                </thead>
                <tbody>
                  {ll.map((v, i) => (
                    <tr key={i}>
                      <th scope="row">{i}</th>
                      <td className="num">{formatNumber(v, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
          >
            <LineChart series={[{ key: "ll", label: "對數概似", values: ll, tone: 1 }]} labels={ll.map((_, i) => `第 ${i} 次`)} format={(v) => formatNumber(v, 0)} height={200} />
          </ChartFrame>
        </details>
    </div>
  );
}

export default function RegimesPage({ route }: { route: RegimesRoute }) {
  useDocumentTitle("市場狀態偵測");
  const overview = useDataset("overview.json");
  const regimes = useDataset("regimes.json");
  return (
    <div className="page">
      <PageHead title="市場狀態偵測">
        我們看不到市場「處於什麼狀態」，只看得到每天的報酬。高斯隱藏馬可夫模型假設背後有幾個會持續一段時間的狀態，各有自己的平均報酬與波動，再用 Baum-Welch 估計參數、Viterbi 解出最可能的狀態序列。
      </PageHead>
      <SymbolBar route={route} />
      <Gate<[Overview, Regimes]> states={[overview, regimes]}>{(o, r) => <RegimeView overview={o} regimes={r} route={route} />}</Gate>
    </div>
  );
}
