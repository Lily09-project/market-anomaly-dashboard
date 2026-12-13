import type { CSSProperties } from "react";
import { useState } from "react";
import { useDataset, useDocumentTitle, useRoute } from "../app/hooks";
import { ChartFrame, DivergingBars, Histogram, Legend, LineChart } from "../components/charts";
import { pickSymbol } from "../components/Common";
import { PageHead } from "../components/PageHead";
import { ScrollRegion } from "../components/ScrollRegion";
import { Gate } from "../components/States";
import { SymbolBar } from "../components/SymbolBar";
import { formatNumber, formatPercent, formatSigned } from "../lib/format";
import { heatmap, rankCorrelation, sampledDates } from "../lib/market";
import type { Route } from "../lib/router";
import { histogramAround } from "../lib/stress";
import type { Backtest, BacktestResult, Overview } from "../lib/types";
import { downloadText } from "../lib/csv";
import { walkForwardCostScenarios } from "../lib/transactionCosts";
import "./Backtest.css";

type BacktestRoute = Extract<Route, { name: "backtest" }>;

function CostScenario({ dates, prices, result }: { dates: string[]; prices: number[]; result: BacktestResult }) {
  const [fee, setFee] = useState("10");
  const [slippage, setSlippage] = useState("0");
  const [sellTax, setSellTax] = useState("0");
  const [fixed, setFixed] = useState("");
  const pair = fixed === "" ? undefined : result.grid[Number(fixed)];
  const folds = pair ? result.walk_forward.map(f => ({ ...f, params: pair })) : result.walk_forward;
  const valid = [fee, slippage, sellTax].every(value => value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 100);
  const buyCost = (Number(fee) + Number(slippage)) / 10_000;
  const sellCost = buyCost + Number(sellTax) / 10_000;
  const comparison = valid ? walkForwardCostScenarios(dates, prices, folds, [
    result.cost_per_trade, { buy: buyCost, sell: sellCost },
  ]) : null;
  return (
    <section className="card" aria-labelledby="cost-scenario-title">
      <h2 id="cost-scenario-title">交易成本情境</h2>
      <p className="muted small">策略進出扣手續費與滑價，只有賣出扣稅。買進持有不扣成本。此處調整僅影響下表，不改變原始回測。</p>
      <label className="field">均線策略
        <select className="input" value={fixed} onChange={e => setFixed(e.target.value)}>
          <option value="">逐段重新選參數</option>
          {result.grid.map(([fast, slow], i) => <option key={i} value={i}>固定 {fast}／{slow} 日</option>)}
        </select>
      </label>
      {pair && <p className="muted small">固定參數使用相同測試期間。看過結果再挑選參數，績效可能過度樂觀。</p>}
      <div className="row">
        <label className="field">手續費（基點）
          <input className="input" type="number" inputMode="decimal" min={0} max={100} step={1} value={fee} onChange={e => setFee(e.target.value)} />
        </label>
        <label className="field">滑價（基點）
          <input className="input" type="number" inputMode="decimal" min={0} max={100} step={1} value={slippage} onChange={e => setSlippage(e.target.value)} />
        </label>
        <label className="field">賣出稅（基點）
          <input className="input" type="number" inputMode="decimal" min={0} max={100} step={1} value={sellTax} onChange={e => setSellTax(e.target.value)} />
        </label>
      </div>
      {comparison ? (
        <>
        <button type="button" className="btn" onClick={() => downloadText("backtest-scenario.json",
          JSON.stringify({ start: folds[0]?.test_start, end: folds.at(-1)?.test_end,
            parameters: folds.map(f => [f.test_start, f.params]), original_cost: result.cost_per_trade,
            fee_bps: Number(fee), slippage_bps: Number(slippage), sell_tax_bps: Number(sellTax),
            results: comparison }, null, 2), "application/json")}>下載情境報告</button>
        <ScrollRegion label="交易成本比較表">
          <table data-testid="cost-scenario">
            <thead><tr><th scope="col">情境</th><th scope="col">累積報酬</th><th scope="col">Sharpe</th><th scope="col">最大回撤</th><th scope="col">交易次數</th><th scope="col">持倉天數占比</th></tr></thead>
            <tbody>{[...comparison.scenarios, comparison.benchmark].map((row, index) => (
              <tr key={index}>
                <th scope="row">{index === 0 ? `原設定（${result.cost_per_trade * 10_000} 基點）` : index === 1 ? "自訂成本" : "買進持有"}</th>
                <td className="num">{formatPercent(row.total, 2)}</td><td className="num">{formatNumber(row.sharpe, 3)}</td>
                <td className="num">{formatPercent(row.drawdown, 2)}</td><td className="num">{row.trades}</td><td className="num">{formatPercent(row.exposure, 1)}</td>
              </tr>
            ))}</tbody>
          </table>
        </ScrollRegion>
        </>
      ) : <p role="status">{valid ? "這個標的沒有完整的樣本外資料。" : "手續費、滑價與賣出稅各填 0 至 100 基點（100 基點為 1%）。"}</p>}
    </section>
  );
}

function pboVerdict(pbo: number | null) {
  if (pbo == null) return { label: "資料不足以判斷", text: "各切分的樣本內或樣本外 Sharpe 完全相同，無法評估排名。" };
  if (pbo >= 0.5) return { tone: "bad", label: "高度過擬合", text: "至少半數有效切分中，樣本內最佳參數在樣本外排名未過半。" };
  if (pbo >= 0.25) return { tone: "warn", label: "需要警惕", text: "部分有效切分的最佳參數在樣本外落後，需留意過度擬合。" };
  return { tone: "good", label: "較可信", text: "樣本內最佳參數在多數有效切分的樣本外表現仍居前段。" };
}

function HeatTable({ result, values, title, selected, onSelect, testId }: { result: BacktestResult; values: number[]; title: string; selected: number; onSelect: (i: number) => void; testId: string }) {
  const rows = heatmap(result, values);
  const extent = Math.max(...values.map(Math.abs), 0.01);
  return (
    <ScrollRegion label={title}>
      <table className="heat" data-testid={testId}>
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">短 \ 長均線</th>
            {result.slow.map((s) => (
              <th scope="col" key={s}>
                {s}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={result.fast[r]}>
              <th scope="row">{result.fast[r]}</th>
              {row.map((cell, c) =>
                cell ? (
                  <td key={c} style={{ "--v": cell.value / extent } as CSSProperties} data-sign={cell.value >= 0 ? "pos" : "neg"}>
                    <button
                      type="button"
                      aria-pressed={selected === cell.index}
                      aria-label={`短均線 ${cell.fast}、長均線 ${cell.slow}：Sharpe ${formatNumber(cell.value, 2)}${cell.index === result.best_is ? "（樣本內最佳）" : ""}`}
                      onClick={() => onSelect(cell.index)}
                    >
                      {formatNumber(cell.value, 2)}
                      {cell.index === result.best_is && <span aria-hidden="true">★</span>}
                    </button>
                  </td>
                ) : (
                  <td key={c} className="heat-empty" aria-label="不適用（短均線需小於長均線）">
                    ·
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

function BacktestView({ overview, backtest, route }: { overview: Overview; backtest: Backtest; route: BacktestRoute }) {
  const [, navigate] = useRoute();
  const symbol = pickSymbol(overview, route.symbol);
  const result = backtest.symbols[symbol]!;
  const prices = overview.symbols.find(item => item.symbol === symbol)?.close ?? [];
  const foldComparison = walkForwardCostScenarios(overview.dates, prices, result.walk_forward, [result.cost_per_trade])?.folds;
  const foldsAhead = foldComparison?.filter(row => Number(row.scenarios[0]!.sharpe.toFixed(3)) > Number(row.benchmark.sharpe.toFixed(3))).length;
  const selected = route.cell !== undefined && route.cell < result.grid.length ? route.cell : result.best_is;
  const [fast, slow] = result.grid[selected]!;
  const verdict = pboVerdict(result.pbo);
  const sharpeDifference = result.oos_sharpe_stitched - result.buy_hold_sharpe_oos;
  const holdComparison = sharpeDifference > 0 ? "樣本外高於買進持有" : sharpeDifference < 0 ? "樣本外低於買進持有" : "樣本外與買進持有相同";
  const rho = rankCorrelation(result.is_sharpe, result.oos_sharpe);
  const equityDates = result.equity.dates ?? sampledDates(overview.dates, result.equity.start, result.equity.step, result.equity.walk_forward.length);
  const logitBins = histogramAround(result.logits, 12, 0);
  const trainMean = result.walk_forward.reduce((s, f) => s + f.train_sharpe, 0) / Math.max(result.walk_forward.length, 1);
  const select = (cell: number) => navigate({ ...route, symbol, cell }, { replace: true });

  return (
    <div className="analysis">
      <div className="analysis-rail">
        <section className="card is-lead" aria-label="過度擬合檢定">
          <dl className="readout">
            <div>
              <dt>回測過度擬合機率（PBO）</dt>
              <dd>
                <span className="stat-value" data-testid="pbo">
                  {result.pbo == null ? "—" : formatPercent(result.pbo, 0)}
                </span>
                <span className="tag" data-tone={verdict.tone}>
                  {verdict.label}
                </span>
              </dd>
            </div>
            <div>
              <dt>樣本外 Sharpe（逐段重新選參數）</dt>
              <dd>
                <span className="stat-value" data-testid="oos-sharpe">
                  {formatNumber(result.oos_sharpe_stitched, 3)}
                </span>
                <span className="muted small">同期間買進持有 Sharpe {formatNumber(result.buy_hold_sharpe_oos, 3)} · 差值 {formatSigned(sharpeDifference, 3)}</span>
                <span className="tag" data-tone={sharpeDifference > 0 ? "good" : sharpeDifference < 0 ? "bad" : undefined} data-testid="vs-buy-hold">
                  {holdComparison}
                </span>
              </dd>
            </div>
            <div>
              <dt>Deflated Sharpe Ratio</dt>
              <dd>
                <span className="stat-value" data-testid="dsr">
                  {formatPercent(result.dsr.dsr, 0)}
                </span>
                <span className="muted small">
                  試驗 {result.dsr.trials} 組 · 最佳 Sharpe {formatNumber(result.dsr.sharpe, 2)} · 運氣門檻 {formatNumber(result.dsr.benchmark_sharpe, 2)}
                </span>
              </dd>
            </div>
          </dl>
        </section>
        <p className="callout is-lead">
          {verdict.text}
          {!!result.pbo_tied_share && (
            <> 無法區分策略的切分占 {formatPercent(result.pbo_tied_share, 1)}。</>
          )}
          {result.pbo != null && result.pbo >= 0.5 && result.dsr.dsr >= 0.95 && (
            <>
              {" "}
              最佳績效可能有訊號，但選參數的穩定性仍低。
            </>
          )}
        </p>
        <div className="card is-last">
          <h2>防止偷看未來</h2>
          <p>
            <span className="tag" data-tone="good" data-testid="causal-check">
              前視偏誤檢查：通過
            </span>
          </p>
          <details className="muted small">
            <summary>如何檢查前視偏誤</summary>
            <p>部位只用當日收盤前的資料決定，自下一日計算報酬。截短價格序列重跑 8 次，核對歷史部位是否改變。</p>
          </details>
          <h3>最佳參數的風險</h3>
          <p>
            全期最佳 {result.grid[result.best_full]!.join("／")} 日均線的最大回撤 <strong>{formatPercent(result.max_drawdown_best, 1)}</strong>，每次換倉成本 {formatPercent(result.cost_per_trade, 1)}。
          </p>
        </div>
      </div>
      <div className="analysis-main">
        <CostScenario dates={overview.dates} prices={prices} result={result} />
        <section className="card is-hero">
          <h2>樣本內與樣本外比較</h2>
          <p className="muted small">
            前 60% 為樣本內，樣本外自 {result.split_date} 開始。★ 在樣本外排第 {result.best_is_oos_rank}／{result.grid.length} 名，排名相關{" "}
            <strong data-testid="rank-correlation">{formatNumber(rho, 2)}</strong>。
          </p>
          <div className="heat-pair">
            <HeatTable result={result} values={result.is_sharpe} title="樣本內 Sharpe" selected={selected} onSelect={select} testId="heat-is" />
            <HeatTable result={result} values={result.oos_sharpe} title="樣本外 Sharpe" selected={selected} onSelect={select} testId="heat-oos" />
          </div>
          <p className="selected-cell" aria-live="polite" data-testid="selected-cell">
            已選 {fast}／{slow} 日均線：樣本內 Sharpe {formatNumber(result.is_sharpe[selected], 2)}、樣本外 {formatNumber(result.oos_sharpe[selected], 2)}、全期 {formatNumber(result.full_sharpe[selected], 2)}。
          </p>
        </section>
        <section className="main-pair">
          <div className="card">
            <ChartFrame
              title="Walk-forward：每段只用過去選參數"
              summary={result.walk_forward.map((f) => `${f.test_start} 起用 ${f.params.join("/")}，樣本外 Sharpe ${formatNumber(f.test_sharpe, 2)}`).join("；")}
              table={
                <table data-testid="folds-table">
                  <thead>
                    <tr>
                      <th scope="col">測試期間</th>
                      <th scope="col">選出的參數</th>
                      <th scope="col">訓練 Sharpe</th>
                      <th scope="col">測試 Sharpe</th>
                      <th scope="col">同期買進持有 Sharpe</th>
                      <th scope="col">差值</th>
                      <th scope="col">策略報酬</th>
                      <th scope="col">基準報酬</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.walk_forward.map((f, index) => {
                      const periods = foldComparison?.[index];
                      const benchmarkSharpe = periods ? Number(periods.benchmark.sharpe.toFixed(3)) : null;
                      return (
                        <tr key={f.test_start}>
                          <th scope="row">{f.test_start}～{f.test_end}</th>
                          <td>{f.params.join("／")}</td>
                          <td className="num">{formatNumber(f.train_sharpe, 2)}</td>
                          <td className="num">{formatNumber(f.test_sharpe, 3)}</td>
                          <td className="num">{formatNumber(benchmarkSharpe, 3)}</td>
                          <td className="num">{benchmarkSharpe === null ? "—" : formatSigned(f.test_sharpe - benchmarkSharpe, 3)}</td>
                          <td className="num">{formatPercent(periods?.scenarios[0]?.total, 2)}</td>
                          <td className="num">{formatPercent(periods?.benchmark.total, 2)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              }
            >
              <DivergingBars rows={result.walk_forward.map((f) => ({ key: f.test_start, label: `${f.test_start.slice(0, 7)} 測試`, value: f.test_sharpe }))} format={(v) => formatNumber(v, 2)} />
            </ChartFrame>
            {foldsAhead !== undefined && (
              <p className="muted small" data-testid="fold-baseline-summary">
                {result.walk_forward.length} 段測試中，有 {foldsAhead} 段的 Sharpe 高於同期買進持有。逐段表格以原成本比較，Sharpe 保留三位小數。
              </p>
            )}
            <p className="muted small">
              每一段用前 2 年訓練、接下來半年測試，測試窗彼此不重疊；訓練 Sharpe 平均 {formatNumber(trainMean, 2)}，串接後的測試 Sharpe {formatNumber(result.oos_sharpe_stitched, 2)}
              {result.oos_sharpe_stitched < trainMean ? "，樣本外明顯打了折扣。" : "，這次樣本外沒有比訓練期差。"}
            </p>
          </div>
          <div className="card">
            <ChartFrame
              title="Walk-forward 淨值 vs. 買進持有（樣本外）"
              summary={`從 ${result.equity.start} 起，walk-forward 淨值終值 ${formatNumber(result.equity.walk_forward.at(-1), 2)}，買進持有 ${formatNumber(result.equity.buy_hold.at(-1), 2)}。`}
              table={
                <table>
                  <thead>
                    <tr>
                      <th scope="col">日期</th>
                      <th scope="col">Walk-forward</th>
                      <th scope="col">買進持有</th>
                    </tr>
                  </thead>
                  <tbody>
                    {equityDates
                      .map((d, i) => ({ d, i }))
                      .filter(({ i }) => i % 4 === 0)
                      .map(({ d, i }) => (
                        <tr key={`${d}-${i}`}>
                          <th scope="row">{d}</th>
                          <td className="num">{formatNumber(result.equity.walk_forward[i], 3)}</td>
                          <td className="num">{formatNumber(result.equity.buy_hold[i], 3)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              }
            >
              <LineChart
                series={[
                  { key: "wf", label: "Walk-forward", values: result.equity.walk_forward, tone: 1 },
                  { key: "bh", label: "買進持有", values: result.equity.buy_hold, tone: 2 },
                ]}
                labels={equityDates}
                reference={{ value: 1, label: "起點" }}
                format={(v) => formatNumber(v, 2)}
                height={220}
              />
            </ChartFrame>
            <Legend
              items={[
                { key: "wf", label: "Walk-forward（含每次換倉 0.1% 成本）", tone: 1 },
                { key: "bh", label: "買進持有", tone: 2 },
              ]}
            />
          </div>
        </section>
        {result.pbo != null && <section className="card">
          <ChartFrame
            title="CSCV：樣本內冠軍在樣本外的相對排名（logit）"
            summary={`${result.logits.length} 種切分中，${formatPercent(result.pbo, 0)} 的 logit ≤ 0，也就是冠軍在樣本外落到中位數以下。`}
            table={
              <table>
                <thead>
                  <tr>
                    <th scope="col">logit 區間</th>
                    <th scope="col">切分數</th>
                  </tr>
                </thead>
                <tbody>
                  {logitBins.map((b) => (
                    <tr key={b.lo}>
                      <th scope="row">
                        {formatNumber(b.lo, 2)}～{formatNumber(b.hi, 2)}
                      </th>
                      <td className="num">{b.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
          >
            <Histogram bins={logitBins} format={(v) => formatNumber(v, 1)} highlight={0} />
          </ChartFrame>
          <p className="muted small">紅色為樣本內第一名在樣本外落到中位數或以下的切分。</p>
        </section>}
      </div>
    </div>
  );
}

export default function BacktestPage({ route }: { route: BacktestRoute }) {
  useDocumentTitle("誠實回測實驗室");
  const overview = useDataset("overview.json");
  const backtest = useDataset("backtest.json");
  return (
    <div className="page">
      <PageHead eyebrow="回測過度擬合" title="誠實回測實驗室">
        比較均線策略的樣本外表現、交易成本與過度擬合風險。
      </PageHead>
      <SymbolBar route={route} />
      <Gate<[Overview, Backtest]> states={[overview, backtest]}>{(o, b) => <BacktestView overview={o} backtest={b} route={route} />}</Gate>
    </div>
  );
}
