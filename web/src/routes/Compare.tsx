import { Shortlist } from "../components/Shortlist";
import { useRef, useState } from "react";
import { useDataset, useDocumentTitle, useRoute } from "../app/hooks";
import { ChartFrame, LineChart } from "../components/charts";
import { Answer, PageHead } from "../components/PageHead";
import { ScrollRegion } from "../components/ScrollRegion";
import { SEARCH_THRESHOLD, SymbolSearch, toSymbolOptions } from "../components/SymbolSearch";
import { EmptyState, Gate } from "../components/States";
import { downloadText, toCsv } from "../lib/csv";
import { formatNumber, formatPercent, formatSigned } from "../lib/format";
import { PERIOD_DAYS, routeToHash, type Period, type Route } from "../lib/router";
import { compareCloses, comparisonMetrics } from "../lib/symbolComparison";
import type { Overview } from "../lib/types";
import { WATCH_KEY, WATCH_LIMIT } from "../lib/watch";
import "./Compare.css";

type CompareRoute = Extract<Route, { name: "compare" }>;

function Comparison({ data, route }: { data: Overview; route: CompareRoute }) {
  const [, navigate] = useRoute();
  const thirdSummary = useRef<HTMLElement>(null);
  const [selection, setSelection] = useState<{ key: string; index: number }>();
  const [third, setThird] = useState<{ for: string | undefined; open: boolean }>({ for: undefined, open: false });
  const symbols = data.symbols.filter((item) => !item.is_control);
  const a = symbols.find((item) => item.symbol === route.symbol) ?? symbols[0];
  const b = symbols.find((item) => item.symbol === route.against) ?? symbols.find((item) => item.symbol !== a?.symbol) ?? a;
  // The optional third symbol; an unknown code in a shared link is simply left out.
  const c = route.also ? symbols.find((item) => item.symbol === route.also) : undefined;
  // The C section follows the user's own toggle, but reopens whenever C itself
  // changes (picked, swapped by a link, or removed), so a chosen C is never hidden.
  const thirdOpen = third.for === c?.symbol ? third.open : Boolean(c);
  if (!a || !b) return <EmptyState title="目前沒有可比較的歷史行情" />;
  const period = route.period ?? "1y";
  const rows = compareCloses(data.dates, a.close, b.close, PERIOD_DAYS[period], c?.close);
  const key = JSON.stringify([a.symbol, b.symbol, c?.symbol, period, route.date, rows?.[0]?.date, rows?.at(-1)?.date]);
  const sharedIndex = route.date ? (rows?.findIndex((row) => row.date === route.date) ?? -1) : -1;
  const startIndex = sharedIndex >= 0 ? sharedIndex : (rows?.length ?? 1) - 1;
  const selectedIndex = selection?.key === key ? selection.index : startIndex;
  const selectedDay = rows?.[selectedIndex];
  const selectDay = (index: number) => setSelection({ key, index });
  const picked = c ? [a, b, c] : [a, b];
  const names = picked.map((item) => `${item.symbol} ${item.name}`);
  const keys: ("a" | "b" | "c")[] = c ? ["a", "b", "c"] : ["a", "b"];
  const tones = [1, 2, 3] as const;
  const update = (patch: Partial<CompareRoute>) => navigate({ name: "compare", symbol: a.symbol, against: b.symbol, also: c?.symbol, period, date: selectedDay?.date, ...patch });
  const options = symbols.map((item) => <option key={item.symbol} value={item.symbol}>{item.symbol} {item.name}</option>);
  const searchable = symbols.length > SEARCH_THRESHOLD;
  const searchOptions = searchable ? toSymbolOptions(symbols) : [];
  const value = (row: { a: number; b: number; c?: number }, k: "a" | "b" | "c") => row[k] ?? Number.NaN;
  const gain = rows ? value(rows.at(-1)!, "a") - value(rows.at(-1)!, "b") : 0;
  const ahead = gain >= 0 ? a : b;
  return (
    <div className="stack">
      {rows && (
        <Answer title={a.symbol === b.symbol ? "請選兩檔不同的標的" : Math.abs(gain) < 0.05 ? `同樣 ${rows.length} 天，兩檔報酬幾乎相同` : `同樣 ${rows.length} 天，${ahead.name}的報酬高出 ${formatNumber(Math.abs(gain), 1)} 個百分點`}>
          {rows[0]!.date} 至 {rows.at(-1)!.date}，起點都設為 100。未計交易成本。
        </Answer>
      )}
      <section className="card compare-controls" aria-label="比較設定">
        <div className="field"><label htmlFor="compare-symbol-a">標的 A</label>{searchable
          ? <SymbolSearch id="compare-symbol-a" label="標的 A" options={searchOptions} value={a.symbol} onChange={(symbol) => update({ symbol })} />
          : <select className="input" id="compare-symbol-a" value={a.symbol} onChange={(event) => update({ symbol: event.target.value })}>{options}</select>}</div>
        <div className="field"><label htmlFor="compare-symbol-b">標的 B</label>{searchable
          ? <SymbolSearch id="compare-symbol-b" label="標的 B" options={searchOptions} value={b.symbol} onChange={(against) => update({ against })} />
          : <select className="input" id="compare-symbol-b" value={b.symbol} onChange={(event) => update({ against: event.target.value })}>{options}</select>}</div>
        <details className="compare-third" open={thirdOpen} onToggle={(event) => {
          const open = event.currentTarget.open;
          if (open !== thirdOpen) setThird({ for: c?.symbol, open });
        }}>
          <summary ref={thirdSummary}>{c ? "第三檔標的" : "加入第三檔標的"}</summary>
          <div className="field"><label htmlFor="compare-symbol-c">標的 C（選填）</label>{searchable
          ? <SymbolSearch id="compare-symbol-c" label="標的 C（選填）" placeholder="加入第三檔" options={searchOptions} value={c?.symbol ?? ""} onChange={(also) => update({ also })} />
          : <select className="input" id="compare-symbol-c" value={c?.symbol ?? ""} onChange={(event) => update({ also: event.target.value || undefined })}>
            <option value="">不加入</option>{options}
          </select>}</div>
        </details>
        <div className="field"><label htmlFor="compare-period">共同交易期間</label><select className="input" id="compare-period" value={period} onChange={(event) => update({ period: event.target.value as Period })}>
          <option value="1y">近 252 個交易日</option><option value="3y">近 756 個交易日</option><option value="all">全部</option>
        </select></div>
        <button className="btn" type="button" disabled={a.symbol === b.symbol}
          onClick={() => update({ symbol: b.symbol, against: a.symbol })}>交換標的 A／B</button>
        {c && <button className="btn" type="button" onClick={() => {
          thirdSummary.current?.focus();
          setThird({ for: undefined, open: false });
          update({ also: undefined });
        }}>移除標的 C</button>}
      </section>
      <Shortlist storage={WATCH_KEY} title="我的自選" limit={WATCH_LIMIT}
        options={new Map(symbols.map(item => [item.symbol, item.symbol + " " + item.name]))}
        current={picked.map(item => item.symbol)} action="比較自選的前 3 檔"
        destination={ids => routeToHash({ name: "compare", symbol: ids[0], against: ids[1], also: ids[2], period })} />
      {rows ? <section className="card">
        <p>{rows[0]!.date} 至 {rows.at(-1)!.date} · {rows.length} 個共同交易日{c ? "（三檔皆有收盤的日期）" : ""}</p>
        {route.date && sharedIndex < 0 && <p className="muted">網址中的日期不在這個比較期間，已顯示最後一個共同交易日。</p>}
        <p className="muted">以同一口徑的收盤價比較，第一個共同交易日為 100。報酬未計交易成本。</p>
        <ChartFrame title="收盤價走勢（起點 100）" summary={`${names.join("、")}，${rows.length} 個共同交易日`} table={<table>
          <thead><tr><th scope="col">日期</th>{names.map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
          <tbody>{rows.map((row) => <tr key={row.date}><th scope="row">{row.date}</th>{keys.map((k) => <td key={k}>{formatNumber(value(row, k), 2)}</td>)}</tr>)}</tbody>
        </table>}>
          <LineChart labels={rows.map((row) => row.date)} series={keys.map((k, i) => ({ key: k, label: names[i]!, values: rows.map((row) => value(row, k)), tone: tones[i]! }))}
            reference={{ value: 100, label: "起點" }} valueFormat={(v) => formatNumber(v, 2)} marker={selectedIndex} onPointSelect={selectDay} />
        </ChartFrame>
        {selectedDay && <div className="compare-day" data-testid="compare-trading-day-values">
          <div className="compare-day-heading">
            <label htmlFor="compare-trading-day">查看交易日</label>
            <time dateTime={selectedDay.date}>{selectedDay.date}</time>
          </div>
          <input className="input" id="compare-trading-day" type="range" min={0} max={rows.length - 1}
            value={selectedIndex} aria-valuetext={selectedDay.date} onChange={(event) => selectDay(Number(event.target.value))} />
          <dl className="compare-readings" aria-label="所選交易日收盤指數">
            {keys.map((k, i) => (
              <div key={k}>
                <dt>
                  <svg width="28" height="10" aria-hidden="true">
                    <line x1="1" x2="27" y1="5" y2="5" className={`series series-${tones[i]}`} />
                  </svg>
                  <span>{k.toUpperCase()} · {names[i]}</span>
                </dt>
                <dd>{formatNumber(value(selectedDay, k), 2)}</dd>
              </div>
            ))}
          </dl>
          <div className="compare-day-footer">
            <p><span>B − A</span> <strong>{formatSigned(selectedDay.b - selectedDay.a, 2)}</strong> 個百分點</p>
            <a href={routeToHash({ name: "compare", symbol: a.symbol, against: b.symbol, also: c?.symbol, period, date: selectedDay.date })}>
              開啟這一天的分享連結
            </a>
          </div>
        </div>}
        <ScrollRegion label="標的統計比較"><table>
          <thead><tr><th scope="col">標的</th><th scope="col" className="num">累積報酬</th><th scope="col" className="num">最大回撤</th><th scope="col" className="num">年化波動</th></tr></thead>
          <tbody>{keys.map((k, i) => {
            const metrics = comparisonMetrics(rows.map((row) => value(row, k)));
            return <tr key={k}><th scope="row">{names[i]}</th><td className="num">{formatPercent(metrics.total)}</td><td className="num">{formatPercent(metrics.drawdown)}</td><td className="num">{formatPercent(metrics.volatility)}</td></tr>;
          })}</tbody>
        </table></ScrollRegion>
        <button className="btn" type="button" onClick={() => downloadText(
          `market-${picked.map((item) => item.symbol).join("-")}.csv`,
          toCsv(
            ["date", "symbol_a", "index_a", "symbol_b", "index_b", ...(c ? ["symbol_c", "index_c"] : []), "difference_pp"],
            rows.map((row) => ({
              date: row.date, symbol_a: a.symbol, index_a: row.a, symbol_b: b.symbol, index_b: row.b,
              ...(c ? { symbol_c: c.symbol, index_c: row.c } : {}),
              difference_pp: row.b - row.a,
            })),
          ), "text/csv;charset=utf-8")}>下載比較 CSV</button>
      </section> : <EmptyState title="共同交易日不足"><p>請選擇其他標的。</p></EmptyState>}
    </div>
  );
}

export default function Compare({ route }: { route: CompareRoute }) {
  useDocumentTitle("標的比較");
  const data = useDataset("overview.json");
  return <div className="page stack"><PageHead title="標的比較" /><Gate<[Overview]> states={[data]}>{(overview) => <Comparison data={overview} route={route} />}</Gate></div>;
}
