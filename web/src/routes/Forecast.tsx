import { useDataset, useDocumentTitle, useRoute } from "../app/hooks";
import { Answer, PageHead } from "../components/PageHead";
import { ScrollRegion } from "../components/ScrollRegion";
import { EmptyState, Gate } from "../components/States";
import { SymbolSearch } from "../components/SymbolSearch";
import { formatNumber, formatPercent, formatSigned } from "../lib/format";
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
        <div className="forecast-primary">
          <dt>HAR-Ridge 與 EWMA 的 QLIKE 差值</dt>
          <dd>
            <strong>{formatSigned(data.delta, 3)}</strong>
            <span>95% 區間 {formatNumber(data.ci95[0], 3)} 至 {formatNumber(data.ci95[1], 3)}</span>
          </dd>
        </div>
        <div>
          <dt>QLIKE（越低越好）</dt>
          <dd className="forecast-comparison">
            <span>HAR-Ridge <b>{formatNumber(data.model_qlike, 3)}</b></span>
            <span>EWMA <b>{formatNumber(data.baseline_qlike, 3)}</b></span>
          </dd>
        </div>
        <div>
          <dt>每日波動平均絕對誤差</dt>
          <dd className="forecast-comparison">
            <span>HAR-Ridge <b>{formatPercent(data.model_vol_mae, 3)}</b></span>
            <span>EWMA <b>{formatPercent(data.baseline_vol_mae, 3)}</b></span>
          </dd>
        </div>
      </dl>
      <p className="muted small">HAR-Ridge 在 {data.quarters_won}／{data.quarters} 季的 QLIKE 較低。</p>
      {data.strategy.ewma && <details className="forecast-costs">
        <summary>查看含成本的風險控管回測</summary>
        <p className="muted small">訊號形成後下一個收盤進場，持有五日，單邊成本 15 個基點。每日波動目標 1.5%，部位上限 100%。休停牌未成交時保留現金，無出場收盤價時以最後可得收盤價估值。</p>
        <ScrollRegion label="風險控管回測"><table>
          <thead><tr><th scope="col">策略</th><th scope="col" className="num">期數</th><th scope="col" className="num">累積淨報酬</th><th scope="col" className="num">最大回撤</th><th scope="col" className="num">年化波動</th></tr></thead>
          <tbody>{strategies.map(([key, label]) => {
            const row = data.strategy[key];
            return row && <tr key={key}><th scope="row">{label}</th><td className="num">{row.periods}</td><td className="num">{formatPercent(row.net_return)}</td><td className="num">{formatPercent(row.max_drawdown)}</td><td className="num">{formatPercent(row.annualized_volatility)}</td></tr>;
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
  const defaultSymbol = market === "tw" ? "2330" : "AAPL";
  const selected = route.symbol
    ? rows.find(({ symbol }) => symbol === route.symbol)
    : rows.find(({ symbol }) => symbol === defaultSymbol) ?? rows[0];
  const model = run?.status === "har_ridge" ? "HAR-Ridge" : "EWMA";
  return (
    <div className="stack">
      {selected && (
        <Answer title={`${selected.name}接下來五天，每天約波動 ${formatPercent(selected.volatility, 2)}`}>
          {run?.status === "har_ridge" && `和簡單基準相差 ${formatSigned((selected.volatility - selected.baseline_volatility) * 100, 2)} 個百分點。`}這是波動大小，不是漲跌方向。
        </Answer>
      )}
      <section className="card forecast-panel" aria-labelledby="forecast-market">
        <div className="forecast-toolbar">
          <h2 id="forecast-market">市場與標的</h2>
          <nav className="forecast-markets" aria-label="預測市場">
            <a className="btn" aria-current={market === "tw" ? "page" : undefined} href={routeToHash({ name: "forecast" })}>台股</a>
            <a className="btn" aria-current={market === "us" ? "page" : undefined} href={routeToHash({ name: "forecast", market: "us" })}>美股</a>
          </nav>
        </div>
        {data.is_simulated && <p className="muted small">目前使用合成資料示範。</p>}
        {run && rows.length > 0 ? (
          <>
            <div className="forecast-selection">
              <div className="field forecast-picker">
                <label htmlFor="forecast-symbol">搜尋預測標的</label>
                <SymbolSearch
                  key={market}
                  id="forecast-symbol"
                  label="搜尋預測標的"
                  options={rows}
                  value={selected?.symbol ?? ""}
                  placeholder="輸入代號或名稱"
                  onChange={(symbol) => navigate({ ...route, symbol })}
                />
              </div>
              <dl className="forecast-context">
                <div><dt>資料日期</dt><dd><time dateTime={run.as_of ?? undefined}>{run.as_of ?? "—"}</time></dd></div>
                <div><dt>使用模型</dt><dd>{model}</dd></div>
                <div><dt>可預測標的</dt><dd>{rows.length.toLocaleString("zh-TW")} 檔</dd></div>
              </dl>
            </div>
            <div aria-live="polite">
              {selected ? (
                <dl className="forecast-readings">
                  <div className="forecast-primary">
                    <dt>未來五日的每日波動預估</dt>
                    <dd><strong>{formatPercent(selected.volatility, 2)}</strong><span>{selected.symbol} · {selected.name}</span></dd>
                  </div>
                  {run.status === "har_ridge" && (
                    <div>
                      <dt>EWMA 基準</dt>
                      <dd>
                        <strong>{formatPercent(selected.baseline_volatility, 2)}</strong>
                        <span>模型與基準相差 {formatSigned((selected.volatility - selected.baseline_volatility) * 100, 2)} 個百分點</span>
                      </dd>
                    </div>
                  )}
                </dl>
              ) : <EmptyState title={`${route.symbol} 目前沒有波動預測`}><p>請搜尋其他標的。</p></EmptyState>}
            </div>
            {run.status === "ewma" && <p className="muted small">HAR-Ridge 尚未通過本市場的發布門檻，預估值採用 EWMA。</p>}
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
      <PageHead title="風險預測">查看未來五日的波動估計，以及模型和基準的樣本外表現。</PageHead>
      <Gate<[ForecastData]> states={[forecast]}>{(data) => <ForecastView data={data} route={route} />}</Gate>
    </div>
  );
}
