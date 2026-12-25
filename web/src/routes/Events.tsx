import { useEffect, useRef, useState } from "react";
import { useDataset, useDocumentTitle } from "../app/hooks";
import { ChartFrame, Legend, LineChart, type Series } from "../components/charts";
import { pickSymbol, StateChip } from "../components/Common";
import { Answer, PageHead } from "../components/PageHead";
import { ScrollRegion } from "../components/ScrollRegion";
import { EmptyState, Gate } from "../components/States";
import { SymbolBar } from "../components/SymbolBar";
import { downloadText, toCsv } from "../lib/csv";
import { dayThree } from "../lib/eventStudy";
import { formatNumber, formatPercent, formatSignedPercent } from "../lib/format";
import { routeToHash, type Route } from "../lib/router";
import type { Events, Overview, Regimes, Study } from "../lib/types";

type EventsRoute = Extract<Route, { name: "events" }>;

function StudyChart({ study, title }: { study: Study; title: string }) {
  const series: Series[] = [{ key: "car", label: "平均累積異常報酬", values: study.post_car, low: study.post_low, high: study.post_high, tone: 1 }];
  const { estimate, interval } = dayThree(study);
  const counts = `${study.n} 個事件${study.event_days === undefined ? "" : `，涵蓋 ${study.event_days} 個交易日`}`;
  return (
    <ChartFrame
      title={`${title}（${counts}）`}
      summary={`事件後第 3 天平均累積異常報酬 ${estimate}，95% 區間 ${interval}。`}
      table={
        <table>
          <thead>
            <tr>
              <th scope="col">事件後第幾天</th>
              <th scope="col">平均 CAR</th>
              <th scope="col">95% 下界</th>
              <th scope="col">95% 上界</th>
            </tr>
          </thead>
          <tbody>
            {study.post_offsets.map((o, i) => (
              <tr key={o}>
                <th scope="row">+{o}</th>
                <td className="num">{formatSignedPercent(study.post_car[i] ?? null, 2)}</td>
                <td className="num">{formatSignedPercent(study.post_low[i] ?? null, 2)}</td>
                <td className="num">{formatSignedPercent(study.post_high[i] ?? null, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      <LineChart series={series} labels={study.post_offsets.map((o) => `+${o} 日`)} reference={{ value: 0, label: "0" }} format={(v) => formatPercent(v, 1)} valueFormat={(v) => formatPercent(v, 2)} height={220} />
    </ChartFrame>
  );
}

function EventsView({ overview, events, regimes, route }: { overview: Overview; events: Events; regimes: Regimes; route: EventsRoute }) {
  const symbol = pickSymbol(overview, route.symbol);
  const list = events.symbols[symbol]?.events ?? [];
  const labels = regimes.labels;
  const selected = list.find((e) => e.date === route.date) ?? list[0];
  const v = events.validation;
  const negative = events.study.negative;
  const positive = events.study.positive;
  const drop = dayThree(negative), jump = dayThree(positive);
  const negSig = drop.signal;
  const posSig = jump.signal;
  const headline = negSig === "up" ? `大跌之後第 3 天，平均反彈 ${drop.estimate}`
    : negSig === "down" ? `大跌之後第 3 天，平均續跌 ${drop.estimate}`
      : negSig === "none" ? "大跌之後，看不出可以預測的方向" : "事件太少，無法判斷大跌之後的方向";
  const [shown, setShown] = useState<"negative" | "positive">("negative");
  const counts = (study: Study) => `${study.n} 個事件${study.event_days === undefined ? "" : `，涵蓋 ${study.event_days} 個交易日`}`;
  const detail = useRef<HTMLDivElement>(null);
  const picked = useRef(route.date);

  // Below 1024px the detail sits above the list, so a tapped date would change it out of
  // sight. Bring its top into view, but only for a new pick, never on first render.
  useEffect(() => {
    if (picked.current === route.date) return;
    picked.current = route.date;
    const box = detail.current;
    if (!box || route.date === undefined) return;
    const header = document.querySelector(".site-header");
    const covered = header && getComputedStyle(header).position === "sticky" ? header.getBoundingClientRect().bottom : 0;
    if (box.getBoundingClientRect().top < covered) box.scrollIntoView({ block: "start" });
  }, [route.date]);

  return (
    <div className="stack">
      <Answer title={headline}>
        {posSig === "insufficient" ? "大漲之後的事件也不足以判斷。"
          : posSig === "none" ? `大漲之後也一樣：第 3 天平均 ${jump.estimate}，95% 區間 ${jump.interval}，涵蓋 0。`
            : `大漲之後則不同：第 3 天平均 ${jump.estimate}，95% 區間 ${jump.interval}，${posSig === "up" ? "高於" : "低於"} 0。`}
      </Answer>
      <div className="section-head">
        <h2>全部標的合計</h2>
        <p>事件研究彙總所有個股，不隨上方標的切換。</p>
      </div>
      <div className="answer-first">
        <section className="verdict-pair" aria-label="事件研究結論">
        <p className="callout verdict-card" data-testid="negative-verdict" data-significant={negSig === "up" || negSig === "down" || undefined}>
          <span className="verdict-label">負向衝擊之後 · 第 3 天{negative.n > 0 && ` · ${counts(negative)}`}</span>
          {negative.n === 0
            ? "沒有足夠事件可估計事件後報酬與 95% 區間。"
            : negSig === "insufficient"
            ? "第 3 天的平均累積異常報酬或 95% 區間缺漏，無法判斷是否顯著。"
            : negSig === "up"
            ? "結論：負向衝擊之後有顯著的反彈——第 3 天的 95% 區間完全在 0 以上。"
            : negSig === "down"
              ? "結論：負向衝擊之後顯著續跌。"
              : "結論：95% 區間涵蓋 0，本次樣本未見顯著的事件後異常報酬。"}
          {v && negative.n > 0 && ` 合成資料的真實答案是：每次負向跳空後連續 ${v.truth_rebound.days} 天各多出 ${formatPercent(v.truth_rebound.per_day, 1)}（合計約 ${formatPercent(v.truth_rebound.days * v.truth_rebound.per_day, 1)}）。`}
        </p>
        <p className="callout verdict-card" data-testid="positive-verdict" data-significant={posSig === "up" || posSig === "down" || undefined}>
          <span className="verdict-label">正向衝擊之後 · 第 3 天{positive.n > 0 && ` · ${counts(positive)}`}</span>
          {positive.n === 0
            ? "沒有足夠事件可估計事件後報酬與 95% 區間。"
            : posSig === "insufficient"
            ? "第 3 天的平均累積異常報酬或 95% 區間缺漏，無法判斷是否顯著。"
            : posSig === "none"
              ? "結論：95% 區間涵蓋 0，本次樣本未見顯著的事件後異常報酬。"
              : `結論：第 3 天的區間${posSig === "up" ? "高於" : "低於"} 0。`}
          {v && positive.n > 0 && posSig === "none" && " 合成資料的設定為正向跳空後沒有延續或反轉。"}
        </p>
        </section>
        <section className="card is-hero" aria-labelledby="study-title">
          <div className="card-head">
            <h3 id="study-title">事件後平均累積異常報酬與 95% 區間</h3>
            <fieldset className="segmented segmented-compact">
              <legend className="visually-hidden">衝擊方向</legend>
              {(["negative", "positive"] as const).map((k) => (
                <label key={k}>
                  <input type="radio" name="study-side" checked={shown === k} onChange={() => setShown(k)} />
                  <span>{k === "negative" ? "負向衝擊" : "正向衝擊"}</span>
                </label>
              ))}
            </fieldset>
          </div>
          {shown === "negative" ? <StudyChart study={negative} title="負向衝擊之後" /> : <StudyChart study={positive} title="正向衝擊之後" />}
          {(negative.event_bootstrap_day3 || positive.event_bootstrap_day3) && negative.n + positive.n > 0 && <details className="small">
            <summary>比較新舊方法的第 3 天 95% 區間</summary>
            {([["負向", negative], ["正向", positive]] as const).filter(([, study]) => study.n > 0).map(([label, study]) => {
              const i = study.post_offsets.indexOf(3);
              const old = study.event_bootstrap_day3;
              // An interval that could not be estimated says so instead of printing "— 至 —".
              const range = (lo: number | null | undefined, hi: number | null | undefined) =>
                lo == null || hi == null ? "無法估計" : `${formatSignedPercent(lo)} 至 ${formatSignedPercent(hi)}`;
              return <p key={label}>{label} · 按日期重抽 {range(study.post_low[i], study.post_high[i])}；逐事件重抽 {range(old?.[0], old?.[1])}。</p>;
            })}
          </details>}
        </section>
        <section className="main-pair">
          {v && (
            <section className="card" aria-label="偵測器驗證">
              <h3 className="panel-title">偵測器驗證</h3>
              <dl className="readout">
                <div>
                  <dt>注入事件召回率</dt>
                  <dd>
                    <span className="stat-value" data-testid="recall">
                      {formatPercent(v.recall, 0)}
                    </span>
                    <span className="muted small">
                      合成資料中注入 {v.injected} 個跳空，找到 {v.matched} 個
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>精確率</dt>
                  <dd>
                    <span className="stat-value">{formatPercent(v.precision, 0)}</span>
                    <span className="muted small">偵測到 {v.detected} 個異常日，其中屬於注入跳空的比例</span>
                  </dd>
                </div>
                <div>
                  <dt>對照組誤報</dt>
                  <dd>
                    <span className="stat-value" data-testid="control-events">
                      {events.control_events}
                    </span>
                    <span className="muted small">隨機漫步對照組上被判為異常的天數</span>
                  </dd>
                </div>
              </dl>
            </section>
          )}
          <section className="card">
            <h3>方法</h3>
            <p>
              異常定義：暖機 252 個交易日後，每 63 日只用此前最多 504 日重估 HMM，逐日計算 z 分數，|z| &gt; {events.threshold} 視為異常。
            </p>
            <p>
              異常報酬採平均調整模型：事件日的報酬減去該股在事件前第 120 至第 11 天的平均報酬。事件窗為前 5 天到後 10 天。
              {negative.event_days !== undefined
                ? "信賴區間按交易日分群重抽 2,000 次。同一天的股票事件一同抽入，各次抽樣仍按事件取平均。相近日期的事件窗可能重疊。"
                : "這份舊快照的信賴區間以逐事件重抽估計。"}
            </p>
          </section>
        </section>
      </div>

      <div className="section-head">
        <h2>{symbol} 的異常日</h2>
        <p>點選日期，看單一事件之後的累積異常報酬。</p>
      </div>

      {list.length === 0 ? (
        <EmptyState title="這個標的沒有異常日">
          <p>{overview.symbols.find((s) => s.symbol === symbol)?.is_control ? "隨機漫步對照組沒有被誤判的異常日——偵測器沒有把雜訊當成事件。" : `暖機期之後沒有任何一天的 |z| 超過 ${events.threshold}。`}</p>
        </EmptyState>
      ) : (
        <section className="analysis analysis-wide-rail" aria-label={`${symbol} 的異常日`}>
          <div className="analysis-rail">
          <div className="card">
            <div className="panel-head">
              <h3>異常日列表（{list.length}）</h3>
              <button
                type="button"
                className="btn"
                onClick={() =>
                  downloadText(
                    `events-${symbol}.csv`,
                    toCsv(
                      ["date", "symbol", "return", "z", "state", "injected"],
                      list.map((e) => ({ date: e.date, symbol, return: e.return, z: e.z, state: labels[e.state], injected: e.injected === null ? "" : e.injected ? "yes" : "no" })),
                    ),
                    "text/csv;charset=utf-8",
                  )
                }
              >
                下載 CSV
              </button>
            </div>
            <ScrollRegion label="異常日列表">
              <table className="events-table" data-testid="events-table">
                <thead>
                  <tr>
                    <th scope="col">日期</th>
                    <th scope="col" className="num">報酬</th>
                    <th scope="col" className="num">z</th>
                    <th scope="col">當時狀態</th>
                    {v && <th scope="col">注入？</th>}
                  </tr>
                </thead>
                <tbody>
                  {list.map((e) => (
                    <tr key={e.date} aria-current={selected?.date === e.date ? "true" : undefined}>
                      <th scope="row">
                        <a href={routeToHash({ name: "events", symbol, date: e.date })} aria-current={selected?.date === e.date ? "date" : undefined}>{e.date}</a>
                      </th>
                      <td className="num">{formatSignedPercent(e.return, 2)}</td>
                      <td className="num">{formatNumber(e.z, 1)}</td>
                      <td>
                        <StateChip state={e.state} labels={labels} />
                      </td>
                      {v && <td>{e.injected ? "是" : "否"}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollRegion>
          </div>
          </div>
          <div className="analysis-main">
          {selected && (
            <div className="card is-lead" data-testid="event-detail" ref={detail}>
              <h3 className="event-detail-title">
                <time dateTime={selected.date}>{selected.date}</time> 異常事件
              </h3>
              <dl className="event-detail-stats">
                <div><dt>當日報酬</dt><dd>{formatSignedPercent(selected.return, 2)}</dd></div>
                <div><dt>異常程度（z）</dt><dd>{formatNumber(selected.z, 1)}</dd></div>
                <div><dt>當時市場狀態</dt><dd><StateChip state={selected.state} labels={labels} /></dd></div>
              </dl>
              {selected.car_post ? (
                <>
                  <ChartFrame
                    title="這一個事件之後的累積異常報酬"
                    summary={`第 10 天累積 ${formatSignedPercent(selected.car_post.at(-1) ?? null)}。單一事件的雜訊很大，只有平均多個事件才看得出規律。`}
                    table={
                      <table>
                        <thead>
                          <tr>
                            <th scope="col">事件後</th>
                            <th scope="col" className="num">CAR</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selected.car_post.map((c, i) => (
                            <tr key={i}>
                              <th scope="row">+{i + 1}</th>
                              <td className="num">{formatSignedPercent(c, 2)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    }
                  >
                    <LineChart
                      series={[{ key: "one", label: "此事件", values: selected.car_post, tone: 2 }]}
                      labels={selected.car_post.map((_, i) => `+${i + 1} 日`)}
                      reference={{ value: 0, label: "0" }}
                      format={(x) => formatPercent(x, 1)}
                      valueFormat={(x) => formatPercent(x, 2)}
                      height={200}
                    />
                  </ChartFrame>
                  <Legend items={[{ key: "one", label: "此事件的累積異常報酬", tone: 2 }]} />
                </>
              ) : (
                <p className="muted">這個事件太靠近資料開頭或結尾，沒有完整的估計窗或事件窗，所以不納入事件研究。</p>
              )}
            </div>
          )}
          </div>
        </section>
      )}
    </div>
  );
}

export default function EventsPage({ route }: { route: EventsRoute }) {
  useDocumentTitle("異常事件研究");
  const overview = useDataset("overview.json");
  const events = useDataset("events.json");
  const regimes = useDataset("regimes.json");
  return (
    <div className="page">
      <PageHead title="異常事件：之後會發生什麼？">
        「異常」是相對於當下市場狀態而言：高波動期間跌 3% 很平常，平穩期間跌 3% 就很罕見。偵測器只用當時以前的資訊計算 z 分數，再問一個誠實的問題：異常日之後，報酬可以預測嗎？
      </PageHead>
      <SymbolBar route={route} />
      <Gate<[Overview, Events, Regimes]> states={[overview, events, regimes]}>{(o, e, r) => <EventsView overview={o} events={e} regimes={r} route={route} />}</Gate>
    </div>
  );
}
