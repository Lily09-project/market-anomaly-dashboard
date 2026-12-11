import { useDataset, useDocumentTitle, useRoute } from "../app/hooks";
import { PageHead } from "../components/PageHead";
import { EmptyState, Gate } from "../components/States";
import { formatPercent, formatSignedPercent } from "../lib/format";
import { routeToHash, type Route } from "../lib/router";
import type { ForecastData } from "../lib/types";
import "./Forecast.css";

type ForecastRoute = Extract<Route, { name: "forecast" }>;

function ForecastView({ data, route }: { data: ForecastData; route: ForecastRoute }) {
  const [, navigate] = useRoute();
  const market = route.market ?? "tw";
  const rows = data[market];
  const beatBaseline = rows.filter((row) => row.mae < row.baseline_mae).length;
  const selected = rows.find(({ symbol }) => symbol === route.symbol) ??
    rows.find(({ symbol }) => symbol === (market === "tw" ? "2330" : "AAPL")) ?? rows[0];

  return (
    <div className="stack">
      <section className="card forecast-panel" aria-labelledby="forecast-market">
        <div className="forecast-toolbar">
          <h2 id="forecast-market">選擇市場與標的</h2>
          <nav className="forecast-markets" aria-label="預測市場">
            <a className="btn" aria-current={market === "tw" ? "page" : undefined} href={routeToHash({ name: "forecast" })}>台股</a>
            <a className="btn" aria-current={market === "us" ? "page" : undefined} href={routeToHash({ name: "forecast", market: "us" })}>美股</a>
          </nav>
        </div>
        {data.is_simulated && <p className="muted small">目前使用合成資料示範模型。</p>}
        {selected ? (
          <>
            <p className="muted small">樣本外誤差低於零報酬基準：{beatBaseline} / {rows.length} 檔</p>
            <label className="field forecast-picker">
              <span>標的（{rows.length.toLocaleString("zh-TW")} 檔可預測）</span>
              <select className="input" value={selected.symbol} onChange={(event) => {
                navigate({ ...route, symbol: event.target.value });
              }}>
                {rows.map((row) => <option key={row.symbol} value={row.symbol}>{row.symbol} · {row.name}</option>)}
              </select>
            </label>
            {market === "us" && rows.length < data.us_requested && (
              <p className="muted small">本次有 {data.us_requested - rows.length} 檔美股缺少足夠的日線。</p>
            )}
            <dl className="forecast-readings" aria-live="polite">
              <div>
                <dt>下一交易日預測報酬</dt>
                <dd>
                  <strong>{formatSignedPercent(selected.forecast_return, 2)}</strong>
                  <span>以 {selected.as_of} 收盤資料估計</span>
                </dd>
              </div>
              <div>
                <dt>樣本外平均誤差</dt>
                <dd>
                  <strong>{formatPercent(selected.mae, 3)}</strong>
                  <span>{selected.evaluation_n} 次預測 · {selected.evaluation_from} 至 {selected.evaluation_to}</span>
                </dd>
              </div>
              <div>
                <dt>零報酬基準誤差</dt>
                <dd>
                  <strong>{formatPercent(selected.baseline_mae, 3)}</strong>
                  <span>{selected.mae < selected.baseline_mae ? "模型在這段評估期的誤差較低" : selected.mae > selected.baseline_mae ? "基準在這段評估期的誤差較低" : "模型與基準誤差相同"}</span>
                </dd>
              </div>
            </dl>
          </>
        ) : <EmptyState title={market === "us" ? "目前沒有可用的美股預測" : "目前沒有可用的台股預測"} />}
      </section>
      <details className="card forecast-method">
        <summary>模型與資料來源</summary>
        <p>使用 1、5、20 日報酬與 20 日波動訓練 Ridge 迴歸。評估依時間往前推進，每 21 筆重新訓練一次，並用同一批日期與「預測報酬為 0%」的基準比較。</p>
        <p>台股與美股分開使用各自的交易日。日線資料由 <a href="https://finmind.github.io/">FinMind</a> 提供。預測供研究使用，不構成投資建議。</p>
      </details>
    </div>
  );
}

export default function Forecast({ route }: { route: ForecastRoute }) {
  useDocumentTitle("股價預測");
  const forecast = useDataset("forecast.json");
  return (
    <div className="page stack">
      <PageHead eyebrow="機器學習研究" title="股價預測">看台股與美股的下一交易日報酬估計，以及模型過去的預測誤差。</PageHead>
      <Gate<[ForecastData]> states={[forecast]}>{(data) => <ForecastView data={data} route={route} />}</Gate>
    </div>
  );
}
