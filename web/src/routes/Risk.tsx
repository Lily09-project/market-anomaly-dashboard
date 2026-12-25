import { useDataset, useDocumentTitle, useRoute } from "../app/hooks";
import { ChartFrame, Legend, LineChart } from "../components/charts";
import { DEFAULT_SYMBOL, pickSymbol, StateChip } from "../components/Common";
import { Answer, PageHead } from "../components/PageHead";
import { ScrollRegion } from "../components/ScrollRegion";
import { Gate } from "../components/States";
import { SymbolBar } from "../components/SymbolBar";
import { SEARCH_THRESHOLD, SymbolSearch, toSymbolOptions } from "../components/SymbolSearch";
import { downloadText, toCsv } from "../lib/csv";
import { formatNumber, formatPercent, formatSignedPercent } from "../lib/format";
import { statesByDay } from "../lib/market";
import { drawdownEpisodes, performanceByState, poolBreadth, rollingRelative, simpleReturns, worstWindows } from "../lib/rollingRisk";
import { RISK_WINDOWS, type Route } from "../lib/router";
import type { Overview, Regimes } from "../lib/types";
import "./Risk.css";

type RiskRoute = Extract<Route, { name: "risk" }>;

function RiskView({ overview, regimes, route }: { overview: Overview; regimes: Regimes; route: RiskRoute }) {
  const [, navigate] = useRoute();
  const symbol = pickSymbol(overview, route.symbol);
  const pool = overview.symbols.filter((s) => !s.is_control);
  const series = overview.symbols.find((s) => s.symbol === symbol)!;
  // The market ETF by default; for the ETF itself, its largest holding.
  const benchmark = [route.against, DEFAULT_SYMBOL, "2330"].map((code) => pool.find((s) => s.symbol === code && code !== symbol)).find(Boolean)
    ?? pool.find((s) => s.symbol !== symbol) ?? series;
  const window = route.window ?? 60;
  const { dates } = overview;
  const days = dates.slice(1);
  const returns = simpleReturns(series.close);
  const rolling = rollingRelative(returns, simpleReturns(benchmark.close), window);
  const latest = rolling.at(-1)!;
  const volatilities = rolling.flatMap((r) => (r.volatility === null ? [] : [r.volatility]));
  const rank = latest.volatility === null ? null : volatilities.filter((v) => v <= latest.volatility!).length / volatilities.length;
  // Rounded down, so 100% is only said when no day was higher.
  const above = rank === null ? null : `${Math.floor(rank * 100)}%`;
  const episodes = drawdownEpisodes(series.close);
  const open = episodes.find((e) => e.recovery === null);
  const current = open ? series.close.at(-1)! / series.close[open.peak]! - 1 : 0;
  const regime = regimes.symbols[symbol];
  const states = regime ? performanceByState(returns, statesByDay(regime.segments, returns.length), regimes.labels.length) : [];
  const breadth = poolBreadth(pool.map((s) => s.close), 60);
  const update = (patch: Partial<RiskRoute>) => navigate({ ...route, symbol, ...patch }, { replace: true });
  const others = pool.filter((s) => s.symbol !== symbol);

  return (
    <div className="answer-first risk-page">
      <Answer title={rank === null ? `資料未滿 ${window} 日，還算不出波動`
        : rank === 1 ? `近 ${window} 日的波動，是這段歷史的最高點`
          : `近 ${window} 日的波動，高過這段歷史 ${above} 的交易日`}>
        年化波動 {formatPercent(latest.volatility)}。{open ? `目前比 ${dates[open.peak]} 的前高低 ${formatPercent(-current)}。` : "收盤價就在歷史高點。"}
      </Answer>
      <dl className="facts" aria-label="目前風險">
        <div className="kpi">
          <dt>近 {window} 日年化波動</dt>
          <dd><span className="kpi-value" data-testid="risk-vol">{formatPercent(latest.volatility)}</span>
            {above !== null && <span className="kpi-note">高於這段歷史 {above} 的交易日</span>}</dd>
        </div>
        <div className="kpi">
          <dt>距離前高</dt>
          <dd><span className="kpi-value" data-testid="risk-drawdown">{formatPercent(current)}</span>
            <span className="kpi-note">{open ? `前高在 ${dates[open.peak]}` : "目前就在歷史高點"}</span></dd>
        </div>
        <div className="kpi">
          <dt>對 {benchmark.symbol} 的 Beta</dt>
          <dd><span className="kpi-value" data-testid="risk-beta">{formatNumber(latest.beta, 2)}</span>
            <span className="kpi-note">相關係數 {formatNumber(latest.correlation, 2)}</span></dd>
        </div>
        <div className="kpi">
          <dt>站上 60 日均線的比例</dt>
          <dd><span className="kpi-value" data-testid="risk-breadth">{formatPercent(breadth.at(-1), 0)}</span>
            <span className="kpi-note">本站 {pool.length} 檔標的</span></dd>
        </div>
      </dl>

      <section className="card" aria-labelledby="risk-rolling">
        <h2 id="risk-rolling">風險怎麼變化？</h2>
        <div className="risk-controls">
          <fieldset className="segmented segmented-compact">
            <legend className="visually-hidden">滾動天數</legend>
            {RISK_WINDOWS.map((n) => (
              <label key={n}><input type="radio" name="risk-window" checked={window === n} onChange={() => update({ window: n })} /><span>{n} 日</span></label>
            ))}
          </fieldset>
          <div className="field"><label htmlFor="risk-against">比較基準</label>
            {others.length > SEARCH_THRESHOLD
              ? <SymbolSearch id="risk-against" label="比較基準" options={toSymbolOptions(others)} value={benchmark.symbol} onChange={(against) => update({ against })} />
              : <select className="input" id="risk-against" value={benchmark.symbol} onChange={(e) => update({ against: e.target.value })}>
                {others.map((s) => <option key={s.symbol} value={s.symbol}>{s.symbol} {s.name}</option>)}
              </select>}
          </div>
        </div>
        <p className="muted small">每一點只用當天以前的 {window} 個交易日。未滿 {window} 日的開頭留空。</p>
        <ChartFrame title={`${window} 日滾動年化波動`} summary={`最新 ${formatPercent(latest.volatility)}`}
          table={<table data-testid="risk-table"><thead><tr><th scope="col">日期</th><th scope="col" className="num">年化波動</th></tr></thead>
            <tbody>{days.map((date, i) => <tr key={date}><th scope="row">{date}</th><td className="num">{formatPercent(rolling[i]!.volatility)}</td></tr>)}</tbody></table>}>
          <LineChart labels={days} format={(v) => formatPercent(v, 0)} valueFormat={(v) => formatPercent(v, 1)}
            series={[{ key: "vol", label: "年化波動", values: rolling.map((r) => r.volatility), tone: 1 }]} />
        </ChartFrame>
        <ChartFrame title={`對 ${benchmark.symbol} ${benchmark.name} 的滾動相關與 Beta`} summary={`最新相關 ${formatNumber(latest.correlation, 2)}，Beta ${formatNumber(latest.beta, 2)}`}
          table={<table><thead><tr><th scope="col">日期</th><th scope="col" className="num">Beta</th><th scope="col" className="num">相關係數</th></tr></thead>
            <tbody>{days.map((date, i) => <tr key={date}><th scope="row">{date}</th><td className="num">{formatNumber(rolling[i]!.beta, 2)}</td><td className="num">{formatNumber(rolling[i]!.correlation, 2)}</td></tr>)}</tbody></table>}>
          <LineChart labels={days} format={(v) => formatNumber(v, 1)} valueFormat={(v) => formatNumber(v, 2)} reference={{ value: 1, label: "1" }}
            series={[{ key: "beta", label: "Beta", values: rolling.map((r) => r.beta), tone: 2 }, { key: "corr", label: "相關係數", values: rolling.map((r) => r.correlation), tone: 3 }]} />
          <Legend items={[{ key: "beta", label: "Beta（對基準漲跌的敏感度）", tone: 2 }, { key: "corr", label: "相關係數（同步程度）", tone: 3 }]} />
        </ChartFrame>
        <button type="button" className="btn" onClick={() => downloadText(`risk-${symbol}-vs-${benchmark.symbol}-${window}d.csv`,
          toCsv(["date", "volatility", "correlation", "beta"], days.map((date, i) => ({ date, ...rolling[i]! }))), "text/csv;charset=utf-8")}>下載滾動風險 CSV</button>
      </section>

      <section className="card" aria-labelledby="risk-episodes">
        <h2 id="risk-episodes">跌下去多深，多久才回來？</h2>
        <p className="muted small">依收盤價計算，從前高算到再次站回前高。天數是交易日。</p>
        <ScrollRegion label="最深的 5 次回撤">
          <table data-testid="risk-episodes">
            <thead><tr><th scope="col">前高</th><th scope="col">谷底</th><th scope="col" className="num">跌幅</th><th scope="col" className="num">下跌天數</th><th scope="col">站回前高</th><th scope="col" className="num">復原天數</th></tr></thead>
            <tbody>{episodes.slice(0, 5).map((e) => (
              <tr key={e.peak}><th scope="row">{dates[e.peak]}</th><td>{dates[e.trough]}</td><td className="num">{formatPercent(e.depth)}</td><td className="num">{e.toTrough}</td>
                <td>{e.recovery === null ? "尚未" : dates[e.recovery]}</td><td className="num">{e.toRecovery ?? "—"}</td></tr>
            ))}</tbody>
          </table>
        </ScrollRegion>
        <h3>這檔標的最差的區間</h3>
        <p className="muted small">從資料裡找出跌最多且互不重疊的區間，沒有套用事件名稱。</p>
        <div className="main-pair">
          {[20, 60].map((length) => (
            <ScrollRegion key={length} label={`最差的 ${length} 個交易日`}>
              <table><caption>{length} 個交易日</caption>
                <thead><tr><th scope="col">起</th><th scope="col">迄</th><th scope="col" className="num">{symbol}</th><th scope="col" className="num">同期 {benchmark.symbol}</th></tr></thead>
                <tbody>{worstWindows(series.close, length, 3).map((w) => (
                  <tr key={w.start}><th scope="row">{dates[w.start]}</th><td>{dates[w.end]}</td><td className="num">{formatPercent(w.change)}</td>
                    <td className="num">{formatSignedPercent(benchmark.close[w.end]! / benchmark.close[w.start]! - 1)}</td></tr>
                ))}</tbody>
              </table>
            </ScrollRegion>
          ))}
        </div>
      </section>

      <section className="card" aria-labelledby="risk-states">
        <h2 id="risk-states">不同市場狀態下的表現</h2>
        <p className="muted small">狀態由整段歷史事後判定，當時的投資人看不到，所以只能拿來描述風險，不能當交易訊號。</p>
        <ScrollRegion label="各市場狀態的日報酬統計">
          <table data-testid="risk-states">
            <thead><tr><th scope="col">狀態</th><th scope="col" className="num">交易日</th><th scope="col" className="num">年化平均報酬</th><th scope="col" className="num">年化波動</th><th scope="col" className="num">Sharpe</th><th scope="col" className="num">上漲日占比</th><th scope="col" className="num">最差單日</th></tr></thead>
            <tbody>{states.map((s) => (
              <tr key={s.state}><th scope="row"><StateChip state={s.state} labels={regimes.labels} /></th><td className="num">{s.days}</td>
                {s.days ? <><td className="num">{formatSignedPercent(s.mean)}</td><td className="num">{formatPercent(s.volatility)}</td><td className="num">{formatNumber(s.sharpe, 2)}</td><td className="num">{formatPercent(s.positive, 0)}</td><td className="num">{formatPercent(s.worst)}</td></>
                  : <td colSpan={5}>沒有這種狀態的交易日</td>}</tr>
            ))}</tbody>
          </table>
        </ScrollRegion>
      </section>

      <section className="card" aria-labelledby="risk-breadth">
        <h2 id="risk-breadth">是少數股票在撐，還是大家一起漲？</h2>
        <ChartFrame title="收盤高於自己 60 日均線的標的比例" summary={`最新 ${formatPercent(breadth.at(-1), 0)}`}
          table={<table><thead><tr><th scope="col">日期</th><th scope="col" className="num">比例</th></tr></thead><tbody>{dates.map((date, i) => <tr key={date}><th scope="row">{date}</th><td className="num">{formatPercent(breadth[i], 1)}</td></tr>)}</tbody></table>}>
          <LineChart labels={dates} format={(v) => formatPercent(v, 0)} valueFormat={(v) => formatPercent(v, 1)} reference={{ value: 0.5, label: "一半" }} series={[{ key: "breadth", label: "比例", values: breadth, tone: 1 }]} />
        </ChartFrame>
        <p className="muted small">只含本站收錄的 {pool.length} 檔，且全都存續至今。早期已下市的公司不在內，歷史比例可能偏高。資料沒有產業分類，因此不提供產業強弱。</p>
      </section>
    </div>
  );
}

export default function Risk({ route }: { route: RiskRoute }) {
  useDocumentTitle("風險變化");
  const overview = useDataset("overview.json");
  const regimes = useDataset("regimes.json");
  return (
    <div className="page">
      <PageHead title="風險變化">波動、連動、回撤與復原，看風險怎麼隨時間改變。</PageHead>
      <SymbolBar route={route} />
      <Gate<[Overview, Regimes]> states={[overview, regimes]}>{(o, r) => <RiskView overview={o} regimes={r} route={route} />}</Gate>
    </div>
  );
}
