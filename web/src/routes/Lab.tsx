import {History} from "../components/Research";
import { useState, type FormEvent } from "react";
import { useDataset, useDocumentTitle, useRoute } from "../app/hooks";
import { ChartFrame, Legend, LineChart } from "../components/charts";
import { NumberField, pickSymbol } from "../components/Common";
import { Answer, PageHead } from "../components/PageHead";
import { ScrollRegion } from "../components/ScrollRegion";
import { EmptyState, Gate } from "../components/States";
import { SymbolBar } from "../components/SymbolBar";
import { downloadText, toCsv } from "../lib/csv";
import { formatNumber, formatPercent, formatSignedPercent } from "../lib/format";
import { LAB_LIMITS, parseRoute, routeToHash, type Route } from "../lib/router";
import { runLab, type LabMetrics, type LabSettings } from "../lib/strategyLab";
import { useStoredList } from "../lib/storedList";
import type { Overview } from "../lib/types";
import "./Risk.css";

type LabRoute = Extract<Route, { name: "lab" }>;
const COSTS = [0, 10, 20, 50, 100];

function ResearchPresets({ route, date }: { route: LabRoute; date: string }) {
  const { ids, change, temporary } = useStoredList("market:research-presets");
  const [, navigate] = useRoute();
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const entries = ids.slice(0, 8).flatMap(raw => {
    try {
      const value: unknown = JSON.parse(raw);
      if (!Array.isArray(value) || value.length !== 3) return [];
      const [label, hash, savedDate] = value;
      if (typeof label !== "string" || !label.trim() || label.length > 32
        || typeof hash !== "string" || typeof savedDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(savedDate)) return [];
      const saved = parseRoute(hash);
      return saved.name === "lab" ? [{ label, saved, savedDate, raw }] : [];
    } catch {
      return [];
    }
  });
  function save(event: FormEvent) {
    event.preventDefault();
    const label = name.normalize("NFKC").trim();
    if (!label || label.length > 32) return setMessage("請輸入 1 到 32 個字的設定名稱。");
    if (entries.some(entry => entry.label === label)) return setMessage("名稱已使用，請換個名稱。");
    if (entries.length >= 8) return setMessage("最多保存八組設定。");
    change([...entries.map(entry => entry.raw), JSON.stringify([label, routeToHash(route), date])]);
    setName("");
    setMessage(`已保存「${label}」。`);
  }
  return (
    <details className="card research-presets">
      <summary>研究設定 · {entries.length}／8</summary>
      <p className="small muted">保存設定的標的、日期和成本。載入時用當前資料重新試算。</p>
      <form className="row" onSubmit={save}>
        <label className="field">研究設定名稱<input className="input" maxLength={32} value={name}
          onChange={event => setName(event.target.value)} /></label>
        <button className="btn" type="submit">保存研究設定</button>
      </form>
      {(message || temporary) && <p role="status">{message}{temporary && "關閉頁面後，未能儲存的設定會清除。"}</p>}
      <ul>{entries.map(entry => (
        <li key={entry.raw} className="row">
          <span>{entry.label} · 來源資料至 {entry.savedDate}</span>
          <button className="btn" type="button" onClick={() => {
            navigate(entry.saved, { replace: true });
            setMessage(`已載入「${entry.label}」。`);
          }}>載入 {entry.label}</button>
          <button className="btn" type="button" onClick={() => {
            change(entries.filter(item => item.raw !== entry.raw).map(item => item.raw));
            setMessage(`已移除「${entry.label}」。`);
          }}>移除 {entry.label}</button>
        </li>
      ))}</ul>
    </details>
  );
}

function LabView({ overview, route }: { overview: Overview; route: LabRoute }) {
  const [, navigate] = useRoute();
  const symbol = pickSymbol(overview, route.symbol);
  const series = overview.symbols.find((s) => s.symbol === symbol)!;
  const { dates } = overview;
  const first = dates[0]!, last = dates.at(-1)!;
  const rule = route.rule ?? "cross";
  const fast = route.fast ?? 20, slow = route.slow ?? 60;
  const start = route.start ?? first, end = route.end ?? last;
  const fee = route.fee ?? 10, tax = route.tax ?? 0;
  const settings: LabSettings = { rule, fast, slow, start, end, buyCost: fee / 10_000, sellCost: (fee + tax) / 10_000 };
  const result = runLab(dates, series.close, settings);
  const [base, setBase] = useState<{ title: string; metrics: LabMetrics } | null>(null);
  const update = (patch: Partial<LabRoute>) => navigate({ ...route, symbol, ...patch }, { replace: true });
  const number = (key: "fast" | "slow" | "fee" | "tax", label: string, value: number) => (
    <NumberField key={key} label={label} value={value} limits={LAB_LIMITS[key]} onChange={(n) => update({ [key]: n })} />
  );
  const name = rule === "cross" ? `${fast}／${slow} 日均線` : `${slow} 日動能`;
  const row = (label: string, m: LabMetrics) => (
    <tr key={label}><th scope="row">{label}</th><td className="num">{formatSignedPercent(m.total)}</td><td className="num">{formatSignedPercent(m.annual)}</td><td className="num">{formatPercent(m.volatility)}</td><td className="num">{formatNumber(m.sharpe, 2)}</td><td className="num">{formatPercent(m.drawdown)}</td></tr>
  );

  return (
    <div className="answer-first risk-page">
      {result && (
        <Answer testId="lab-answer" title={`${name}${result.strategy.total > result.benchmark.total ? "贏過" : result.strategy.total < result.benchmark.total ? "輸給" : "等於"}買進持有`}>
          累積 {formatSignedPercent(result.strategy.total)}，買進持有 {formatSignedPercent(result.benchmark.total)}。
          {result.trades.length > 0 && ` ${result.trades.length} 次進場裡，扣成本後有 ${result.trades.filter((t) => t.net > 0).length} 次賺錢。`}
        </Answer>
      )}
      <ResearchPresets route={{ ...route, symbol, rule: route.rule, fast, slow, start, end, fee, tax }} date={last} />
      <section className="lab-settings" aria-label="設定">
        <div className="lab-controls">
          <label className="field">規則
            <select className="input" value={rule} onChange={(e) => update({ rule: e.target.value === "momentum" ? "momentum" : undefined })}>
              <option value="cross">均線交叉</option><option value="momentum">動能（高於 N 日前收盤）</option>
            </select>
          </label>
          {rule === "cross" && number("fast", "短均線（日）", fast)}
          {number("slow", rule === "cross" ? "長均線（日）" : "回看天數 N", slow)}
          <label className="field">開始日<input className="input" type="date" min={first} max={last} value={start} onChange={(e) => e.target.value && update({ start: e.target.value })} /></label>
          <label className="field">結束日<input className="input" type="date" min={first} max={last} value={end} onChange={(e) => e.target.value && update({ end: e.target.value })} /></label>
          {number("fee", "單邊成本（基點）", fee)}
          {number("tax", "賣出稅（基點）", tax)}
        </div>
        <p className="muted small">收盤後決定部位，隔天才開始計算報酬。只做多或空手。100 基點是 1%。設定會寫進網址，可以直接分享。</p>
      </section>
      {result && <section className="card" aria-label="兩組策略比較">
        <h2>兩組策略比較</h2>
        <History value={[symbol,name,start,end,"成本／稅（基點）"+fee+"/"+tax,"資料截至 "+last,"報酬 "+formatSignedPercent(result.strategy.total),"回撤 "+formatPercent(result.strategy.drawdown),"Sharpe "+formatNumber(result.strategy.sharpe,2)].join(" · ")}/>
        <p>先記下 A 組，再更改上方設定作為 B 組。離開試算頁後清除。</p>
        <button className="btn" type="button" onClick={() => setBase({
          title: [symbol, name, start, end, "成本 " + fee + "、稅 " + tax + " 基點"].join(" · "), metrics: result.strategy,
        })}>{base ? "以目前設定取代 A 組" : "記下 A 組"}</button>
        {base && <>
          <button type="button" className="btn" onClick={() => setBase(null)}>清除 A 組</button>
          <p>A 組 · {base.title}</p>
          <p>B 組 · {symbol} · {name} · {start} · {end} · 成本 {fee}、稅 {tax} 基點</p>
          <ScrollRegion label="兩組策略績效"><table><thead><tr>{["組別","累積報酬","年化報酬","年化波動","Sharpe","最大回撤"].map(text => <th key={text} scope="col">{text}</th>)}</tr></thead>
            <tbody>{row("A", base.metrics)}{row("B", result.strategy)}</tbody></table></ScrollRegion>
          <p className="muted small">請核對標的與日期。不同期間的累積報酬不宜直接比較。</p>
        </>}
      </section>}
      {!result ? (
        <EmptyState title="這組設定無法試算"><p>短均線要小於長均線，期間至少要有 21 個交易日，且落在 {first} 至 {last}。</p></EmptyState>
      ) : <>
        <section className="card" aria-labelledby="lab-result">
          <h2 id="lab-result">和買進持有比較</h2>
          <ScrollRegion label="策略與買進持有比較">
            <table data-testid="lab-metrics">
              <thead><tr><th scope="col">方式</th><th scope="col" className="num">累積報酬</th><th scope="col" className="num">年化報酬</th><th scope="col" className="num">年化波動</th><th scope="col" className="num">Sharpe</th><th scope="col" className="num">最大回撤</th></tr></thead>
              <tbody>{row(name, result.strategy)}{row("買進持有", result.benchmark)}</tbody>
            </table>
          </ScrollRegion>
          <p className="muted small">{result.dates[0]} 至 {result.dates.at(-1)}，持有天數占 {formatPercent(result.exposure, 0)}，共 {result.trades.length} 次進場。未滿 252 日不計年化報酬。買進持有不扣成本。</p>
          <p className="notice">這是看著結果調參數的樣本內試算，換過越多組，好成績越可能只是運氣。要判斷參數可不可信，請看「誠實回測」。</p>
          <ChartFrame title="權益曲線（起點 100）" summary={`策略 ${formatNumber(result.equity.at(-1), 1)}，買進持有 ${formatNumber(result.hold.at(-1), 1)}`}
            table={<table><thead><tr><th scope="col">日期</th><th scope="col">策略</th><th scope="col">買進持有</th></tr></thead><tbody>{result.dates.map((date, i) => <tr key={date}><th scope="row">{date}</th><td className="num">{formatNumber(result.equity[i], 2)}</td><td className="num">{formatNumber(result.hold[i], 2)}</td></tr>)}</tbody></table>}>
            <LineChart labels={result.dates} format={(v) => formatNumber(v, 0)} valueFormat={(v) => formatNumber(v, 2)} reference={{ value: 100, label: "起點" }}
              series={[{ key: "s", label: name, values: result.equity, tone: 1 }, { key: "h", label: "買進持有", values: result.hold, tone: 2 }]} />
            <Legend items={[{ key: "s", label: name, tone: 1 }, { key: "h", label: "買進持有", tone: 2 }]} />
          </ChartFrame>
          <div className="row">
            <button type="button" className="btn" onClick={() => downloadText(`lab-${symbol}-equity.csv`, toCsv(["date", "strategy", "buy_and_hold"], result.dates.map((date, i) => ({ date, strategy: result.equity[i], buy_and_hold: result.hold[i] }))), "text/csv;charset=utf-8")}>下載權益 CSV</button>
            <button type="button" className="btn" onClick={() => downloadText(`lab-${symbol}-report.json`, JSON.stringify({ symbol, settings, strategy: result.strategy, benchmark: result.benchmark, exposure: result.exposure, trades: result.trades }, null, 2), "application/json")}>下載報告 JSON</button>
          </div>
        </section>
        <div className="main-pair">
          <section className="card" aria-labelledby="lab-trades">
            <h2 id="lab-trades">交易明細</h2>
            {result.trades.length === 0 ? <p>這段期間沒有進場。</p> : (
              <ScrollRegion label="交易明細" className="lab-trades">
                <table data-testid="lab-trades">
                  <thead><tr><th scope="col">進場</th><th scope="col">出場</th><th scope="col" className="num">持有日</th><th scope="col" className="num">扣成本報酬</th></tr></thead>
                  <tbody>{result.trades.map((t) => <tr key={t.entry}><th scope="row">{t.entry}</th><td>{t.exit ?? "持有中"}</td><td className="num">{t.days}</td><td className="num">{formatSignedPercent(t.net)}</td></tr>)}</tbody>
                </table>
              </ScrollRegion>
            )}
          </section>
          <section className="card" aria-labelledby="lab-costs">
            <h2 id="lab-costs">成本提高會怎樣？</h2>
            <ScrollRegion label="成本敏感度">
              <table data-testid="lab-costs">
                <thead><tr><th scope="col">單邊成本</th><th scope="col" className="num">累積報酬</th><th scope="col" className="num">Sharpe</th></tr></thead>
                <tbody>{COSTS.map((bps) => {
                  const r = runLab(dates, series.close, { ...settings, buyCost: bps / 10_000, sellCost: (bps + tax) / 10_000 })!;
                  return <tr key={bps}><th scope="row">{bps} 基點</th><td className="num">{formatSignedPercent(r.strategy.total)}</td><td className="num">{formatNumber(r.strategy.sharpe, 2)}</td></tr>;
                })}</tbody>
              </table>
            </ScrollRegion>
            <p className="muted small">賣出稅維持 {tax} 基點。未考慮成交量限制、漲跌停買不到與除息再投入時點。</p>
          </section>
        </div>
      </>}
    </div>
  );
}

export default function Lab({ route }: { route: LabRoute }) {
  useDocumentTitle("策略試算");
  const overview = useDataset("overview.json");
  return (
    <div className="page">
      <PageHead title="策略試算">自訂規則、期間與成本，看每一筆交易。</PageHead>
      <SymbolBar route={route} />
      <Gate<[Overview]> states={[overview]}>{(o) => <LabView overview={o} route={route} />}</Gate>
    </div>
  );
}
