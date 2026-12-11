import { useDataset, useDocumentTitle, useRoute } from "../app/hooks";
import { PageHead } from "../components/PageHead";
import { ScrollRegion } from "../components/ScrollRegion";
import { EmptyState, Gate } from "../components/States";
import { formatNumber, formatPercent } from "../lib/format";
import { routeToHash, type Route } from "../lib/router";
import type { ForecastData, VolatilityBacktest } from "../lib/types";
import "./Forecast.css";

type ForecastRoute = Extract<Route, { name: "forecast" }>;

function Backtest({ data }: { data: VolatilityBacktest }) {
  const strategies = [["model", "HAR-Ridge"], ["ewma", "EWMA"], ["full_exposure", "固定滿倉"]] as const;
  return (
    <section className="card forecast-panel" aria-labelledby="volatility-backtest">
      <div>
        <h2 id="volatility-backtest">樣本外回測</h2>
        <p className="muted small">{data.from} 至 {data.to} · {data.days} 個交易日 · {data.observations.toLocaleString("zh-TW")} 筆預測</p>
      </div>
      <dl className="forecast-readings">
        <div><dt>HAR-Ridge QLIKE</dt><dd><strong>{formatNumber(data.model_qlike, 3)}</strong></dd></div>
        <div><dt>EWMA QLIKE</dt><dd><strong>{formatNumber(data.baseline_qlike, 3)}</strong></dd></div>
        <div><dt>配對誤差差值</dt><dd><strong>{formatNumber(data.delta, 3)}</strong><span>95% 區間 {formatNumber(data.ci95[0], 3)} 至 {formatNumber(data.ci95[1], 3)}</span></dd></div>
      </dl>
      <p className="muted small">QLIKE 越低越好。HAR-Ridge 在 {data.quarters_won}／{data.quarters} 季誤差較低。每日波動 MAE 為 {formatPercent(data.model_vol_mae, 3)}，EWMA 為 {formatPercent(data.baseline_vol_mae, 3)}。</p>
      {data.strategy.ewma && <details>
        <summary>查看含成本的風險控管回測</summary>
        <p className="muted small">訊號形成後下一個收盤進場，持有五日，單邊成本 15 個基點。每日波動目標 1.5%，部位上限 100%。休停牌未成交時保留現金，無出場收盤價時以最後可得收盤價估值。</p>
        <ScrollRegion label="風險控管回測"><table>
          <thead><tr><th scope="col">策略</th><th scope="col">期數</th><th scope="col">累積淨報酬</th><th scope="col">最大回撤</th><th scope="col">年化波動</th></tr></thead>
          <tbody>{strategies.map(([key, label]) => {
            const row = data.strategy[key];
            return row && <tr key={key}><th scope="row">{label}</th><td>{row.periods}</td><td>{formatPercent(row.net_return)}</td><td>{formatPercent(row.max_drawdown)}</td><td>{formatPercent(row.annualized_volatility)}</td></tr>;
          })}</tbody>
        </table></ScrollRegion>
      </details>}
    </section>
  );
}

function ForecastView({ data, route }: { data: ForecastData; route: ForecastRoute }) {
  const [, navigate] = useRoute();
  const market = route.market ?? "tw";
  const run = data.volatility?.[market];
  const rows = run?.rows ?? [];
  const selected = rows.find(({ symbol }) => symbol === route.symbol) ??
    rows.find(({ symbol }) => symbol === (market === "tw" ? "2330" : "AAPL")) ?? rows[0];
  const model = run?.status === "har_ridge" ? "HAR-Ridge" : "EWMA";
  return (
    <div className="stack">
      <section className="card forecast-panel" aria-labelledby="forecast-market">
        <div className="forecast-toolbar">
          <h2 id="forecast-market">市場與標的</h2>
          <nav className="forecast-markets" aria-label="預測市場">
            <a className="btn" aria-current={market === "tw" ? "page" : undefined} href={routeToHash({ name: "forecast" })}>台股</a>
            <a className="btn" aria-current={market === "us" ? "page" : undefined} href={routeToHash({ name: "forecast", market: "us" })}>美股</a>
          </nav>
        </div>
        {data.is_simulated && <p className="muted small">目前使用合成資料示範。</p>}
        {selected && run ? (
          <>
            <label className="field forecast-picker">
              <span>標的（{rows.length.toLocaleString("zh-TW")} 檔）</span>
              <select className="input" value={selected.symbol} onChange={(event) => navigate({ ...route, symbol: event.target.value })}>
                {rows.map((row) => <option key={row.symbol} value={row.symbol}>{row.symbol} · {row.name}</option>)}
              </select>
            </label>
            <dl className="forecast-readings" aria-live="polite">
              <div><dt>未來五日的每日波動預估</dt><dd><strong>{formatPercent(selected.volatility, 2)}</strong><span>{model} · {run.as_of} 收盤後估計</span></dd></div>
              {run.status === "har_ridge" && <div><dt>EWMA 基準</dt><dd><strong>{formatPercent(selected.baseline_volatility, 2)}</strong></dd></div>}
            </dl>
            {run.status === "ewma" && <p className="muted small">目前使用 EWMA。HAR-Ridge 尚未通過本市場的發布門檻。</p>}
          </>
        ) : <EmptyState title="目前沒有可用的波動預測" />}
      </section>
      {run?.backtest && <Backtest data={run.backtest} />}
      <details className="card forecast-method">
        <summary>模型、發布門檻與資料來源</summary>
        <p>模型用 1、5、20 日波動估計未來五日的平均每日變異數，每季只使用已結算資料重新訓練。最近最多 4 季須涵蓋至少 126 個樣本外交易日和 3 季、多數季度優於 EWMA，且 95% 區塊重抽樣的誤差差值上界小於 0，才發布 HAR-Ridge。</p>
        <p>台美股各用當地交易日。日線由 <a href="https://finmind.github.io/">FinMind</a> 提供。預估值衡量波動大小，與漲跌方向無關。</p>
      </details>
    </div>
  );
}

export default function Forecast({ route }: { route: ForecastRoute }) {
  useDocumentTitle("風險預測");
  const forecast = useDataset("forecast.json");
  return (
    <div className="page stack">
      <PageHead eyebrow="機器學習研究" title="風險預測">查看未來五日的波動估計，以及模型和基準的樣本外表現。</PageHead>
      <Gate<[ForecastData]> states={[forecast]}>{(data) => <ForecastView data={data} route={route} />}</Gate>
    </div>
  );
}
