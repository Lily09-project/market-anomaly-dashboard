import { useDataset, useDocumentTitle, useRoute } from "../app/hooks";
import { ChartFrame, Legend, LineChart, type Series } from "../components/charts";
import { NumberField, pickSymbol } from "../components/Common";
import { Answer, PageHead } from "../components/PageHead";
import { SaveImage } from "../components/SaveImage";
import { ScrollRegion } from "../components/ScrollRegion";
import { EmptyState, Gate } from "../components/States";
import { SymbolBar } from "../components/SymbolBar";
import { AMOUNT_LIMITS, boughtHeadline, DEFAULT_AMOUNT, exactMoney, formatMoney, holdingSpread, runBought, yearsBack, type Plan } from "../lib/bought";
import { formatNumber, formatPercent, formatSignedPercent } from "../lib/format";
import type { Route } from "../lib/router";
import { splitText } from "../lib/stock";
import type { Overview, Provenance } from "../lib/types";
import "./Bought.css";

type BoughtRoute = Extract<Route, { name: "bought" }>;

const BENCHMARK = "0050";
const PLANS: { value: Plan; label: string }[] = [{ value: "once", label: "一次買進" }, { value: "monthly", label: "每月買一次" }];
const HOLDS = [{ days: 63, label: "3 個月" }, { days: 252, label: "1 年" }, { days: 756, label: "3 年" }];

function BoughtView({ overview, provenance, route }: { overview: Overview; provenance: Provenance; route: BoughtRoute }) {
  const [, navigate] = useRoute();
  const symbol = pickSymbol(overview, route.symbol);
  const { dates } = overview;
  const series = overview.symbols.find((s) => s.symbol === symbol)!;
  const benchmark = symbol === BENCHMARK ? undefined : overview.symbols.find((s) => s.symbol === BENCHMARK);
  const first = dates[0]!, last = dates.at(-1)!;
  const plan = route.plan ?? "once";
  const start = route.start ?? yearsBack(dates, 3);
  const amount = route.amount ?? DEFAULT_AMOUNT[plan];
  const result = runBought(dates, series.close, start, amount, plan);
  const other = benchmark && runBought(dates, benchmark.close, start, amount, plan);
  const update = (patch: Partial<BoughtRoute>) => navigate({ ...route, symbol, ...patch }, { replace: true });
  const starts = [{ label: "1 年前", date: yearsBack(dates, 1) }, { label: "3 年前", date: yearsBack(dates, 3) }, { label: "最早", date: first }];
  const split = provenance.price_basis?.splits.find((s) => s.symbol === symbol && s.effective_date > start && s.effective_date <= last);
  const spreads = HOLDS.flatMap(({ days, label }) => { const spread = holdingSpread(series.close, days); return spread ? [{ label, ...spread }] : []; });
  const worth = result?.value.at(-1) ?? 0;
  const gap = other ? worth - other.value.at(-1)! : 0;
  const lines: Series[] = result ? [
    { key: "value", label: `${symbol} ${series.name}`, values: result.value, tone: 1 },
    ...(other ? [{ key: "benchmark", label: `${BENCHMARK} ${benchmark.name}`, values: other.value, tone: 2 as const }] : []),
    { key: "invested", label: "投入的錢", values: result.invested, tone: 4 },
  ] : [];

  const chart = (height: number) => (
    <>
      <LineChart series={lines} labels={result?.dates ?? []} format={(v) => (Math.abs(v) >= 10_000 ? `${formatNumber(v / 10_000, v % 10_000 ? 1 : 0)}萬` : formatNumber(v, 0))} valueFormat={exactMoney} height={height} />
      <Legend items={lines} />
    </>
  );

  return (
    <div className="answer-first bought-page">
      {result && (
        <Answer testId="bought-answer" title={boughtHeadline(result)}>
          {plan === "once" ? `${result.dates[0]} 買進${series.name}，放到 ${last}。` : `${result.dates[0]} 起每月買 ${formatMoney(amount)}的${series.name}，買了 ${result.buys} 次，放到 ${last}。`}
          {result.worst ? `中途最慘在 ${result.worst.date}，帳面賠 ${formatPercent(-result.worst.gain)}。` : "中途沒有一天收盤低於投入的錢。"}
        </Answer>
      )}
      <section className="bought-settings" aria-label="設定">
        <fieldset className="segmented segmented-compact">
          <legend>怎麼買</legend>
          {PLANS.map((p) => (
            <label key={p.value}>
              <input type="radio" name="bought-plan" value={p.value} checked={plan === p.value} onChange={() => update({ plan: p.value === "monthly" ? "monthly" : undefined, amount: undefined })} />
              <span>{p.label}</span>
            </label>
          ))}
        </fieldset>
        {/* A new plan starts from its own default amount, so the field must not keep the old text. */}
        <NumberField key={plan} label={plan === "once" ? "金額（元）" : "每月金額（元）"} value={amount} limits={AMOUNT_LIMITS} onChange={(n) => update({ amount: n })} />
        <div className="bought-start">
          <label className="field">從哪天開始<input className="input" type="date" min={first} max={last} value={start} onChange={(e) => e.target.value && update({ start: e.target.value })} /></label>
          <div className="row">
            {starts.map((s) => <button key={s.label} type="button" className="btn" aria-pressed={start === s.date} onClick={() => update({ start: s.date })}>{s.label}</button>)}
          </div>
        </div>
      </section>
      {!result ? (
        <EmptyState title="這天之後沒有收盤價可以計算"><p>請選 {first} 至 {dates.at(-2)} 之間的日期。</p></EmptyState>
      ) : <>
        <dl className="facts" aria-label="試算結果" data-testid="bought-facts">
          <div className="kpi">
            <dt>投入的錢</dt>
            <dd><span className="kpi-value">{formatMoney(result.invested.at(-1)!)}</span><span className="kpi-note">{result.buys} 次，共 {exactMoney(result.invested.at(-1)!)}</span></dd>
          </div>
          <div className="kpi">
            <dt>現在的價值</dt>
            <dd><span className="kpi-value">{formatMoney(worth)}</span><span className="kpi-note">{exactMoney(worth)}，{formatSignedPercent(result.gain)}</span></dd>
          </div>
          {other && (
            <div className="kpi">
              <dt>同樣的錢買 {BENCHMARK}</dt>
              <dd><span className="kpi-value">{formatMoney(other.value.at(-1)!)}</span><span className="kpi-note">{Math.round(gap) === 0 ? "兩者相同" : `${series.name}${gap > 0 ? "多" : "少"} ${formatMoney(Math.abs(gap))}`}</span></dd>
            </div>
          )}
          <div className="kpi">
            <dt>帳面是賠的日子</dt>
            <dd><span className="kpi-value">{formatPercent(result.underwater, 0)}</span><span className="kpi-note">{result.worst ? `最慘時賠 ${formatPercent(-result.worst.gain)}` : "沒有賠過"}</span></dd>
          </div>
        </dl>
        <p className="notice">只算收盤價，不含現金股利、手續費和稅，也假設可以買零股。過去的漲跌不代表以後。{split && splitText(split)}</p>
        <section className="card">
          <ChartFrame title="這筆錢每天值多少（元）" summary={lines.map((s) => `${s.label} ${exactMoney(s.values.at(-1)!)}`).join("，")}
            table={
              <table data-testid="bought-table">
                <thead><tr><th scope="col">日期</th>{lines.map((s) => <th scope="col" className="num" key={s.key}>{s.label}</th>)}</tr></thead>
                <tbody>{result.dates.flatMap((date, i) => (i % 21 === 0 || i === result.dates.length - 1 ? [<tr key={date}><th scope="row">{date}</th>{lines.map((s) => <td className="num" key={s.key}>{Math.round(s.values[i]!).toLocaleString("en-US")}</td>)}</tr>] : []))}</tbody>
              </table>
            }>
            {chart(300)}
          </ChartFrame>
          <SaveImage chart={chart(280)} card={{
            file: `bought-${symbol}`,
            kicker: `如果當時買了 · ${symbol} ${series.name}`,
            title: boughtHeadline(result),
            figures: [
              { label: plan === "once" ? "買進日" : `每月買 ${formatMoney(amount)}，共 ${result.buys} 次`, value: result.dates[0]! },
              { label: "投入的錢", value: formatMoney(result.invested.at(-1)!) },
              { label: `到 ${last} 的價值`, value: formatMoney(worth) },
              ...(other ? [{ label: `同樣的錢買 ${BENCHMARK}`, value: formatMoney(other.value.at(-1)!) }] : []),
            ],
            chartTitle: "這筆錢每天值多少（元）",
            note: "只算收盤價，不含現金股利、手續費和稅。過去的漲跌不代表以後，不構成投資建議。",
          }} />
        </section>
        {spreads.length > 0 && (
          <section className="card" aria-labelledby="bought-luck">
            <h2 id="bought-luck">換一天買，結果差很多嗎？</h2>
            <p className="muted small">把 {first} 以來每個交易日都當成買進日，各放一段固定時間，看{series.name}的結果分布。和上面選的日期無關。</p>
            <ScrollRegion label="不同買進日的結果">
              <table data-testid="bought-spread">
                <thead><tr><th scope="col">放多久</th><th scope="col" className="num">賺錢的比例</th><th scope="col" className="num">中間的結果</th><th scope="col" className="num">最差</th><th scope="col" className="num">最好</th><th scope="col" className="num">試了幾天</th></tr></thead>
                <tbody>{spreads.map((s) => <tr key={s.days}><th scope="row">{s.label}</th><td className="num">{formatPercent(s.won, 0)}</td><td className="num">{formatSignedPercent(s.median)}</td><td className="num">{formatSignedPercent(s.low)}</td><td className="num">{formatSignedPercent(s.high)}</td><td className="num">{s.starts.toLocaleString("en-US")}</td></tr>)}</tbody>
              </table>
            </ScrollRegion>
            <p className="muted small">相鄰的買進日結果很接近，所以獨立的樣本比天數少很多，放越久越明顯。1 年以 252 個交易日計。</p>
          </section>
        )}
      </>}
    </div>
  );
}

export default function Bought({ route }: { route: BoughtRoute }) {
  useDocumentTitle("如果當時買了");
  const overview = useDataset("overview.json");
  const provenance = useDataset("provenance.json");
  return (
    <div className="page">
      <PageHead title="如果當時買了">選一檔標的、一個日子和一筆錢，看放到現在值多少，中途最多賠多少。</PageHead>
      <SymbolBar route={route} />
      <Gate<[Overview, Provenance]> states={[overview, provenance]}>{(o, p) => <BoughtView overview={o} provenance={p} route={route} />}</Gate>
    </div>
  );
}
