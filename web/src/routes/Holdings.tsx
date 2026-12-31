import {contributions} from "../lib/contribution";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { useDataset, useDocumentTitle } from "../app/hooks";
import { ChartFrame, LineChart } from "../components/charts";
import { MineTabs } from "../components/MineTabs";
import { Answer, PageHead } from "../components/PageHead";
import { SaveImage } from "../components/SaveImage";
import { Gate, Loading } from "../components/States";
import { SymbolSearch } from "../components/SymbolSearch";
import { exactMoney, formatMoney } from "../lib/bought";
import { downloadText } from "../lib/csv";
import { formatNumber, formatPercent, formatSignedPercent } from "../lib/format";
import { COMMON } from "../lib/home";
import {
  addHolding, biggestMove, COST_LIMITS, decodeHoldings, encodeHoldings, HOLDINGS_KEY, HOLDINGS_LIMIT, outcomeText, quoteBook, SHARE_LIMITS, signedMoney, validCost, validShares, valuePortfolio,
  type Holding, type HoldingRow, type Portfolio, type Quote,
} from "../lib/holdings";
import { backupFile, MAX_BACKUP_BYTES, readBackup, type Backup } from "../lib/holdingsFile";
import { holdingsTrend, type TrendPeriod } from "../lib/holdingsTrend";
import { routeToHash } from "../lib/router";
import { useStoredList } from "../lib/storedList";
import type { Summary, TwseMarket } from "../lib/types";
import "./Holdings.css";

const BLANK = { symbol: "", shares: "", cost: "" };
const PICTURE_ROWS = 8;
const signOf = (value: number | null) => (value === null ? 0 : Math.sign(Math.round(value)));
const lots = (shares: number) => (shares % 1000 === 0 ? `${(shares / 1000).toLocaleString("en-US")} 張` : `${shares.toLocaleString("en-US")} 股`);

function Conclusion({ portfolio, date }: { portfolio: Portfolio; date: string }) {
  const { rows, value, paid, gain, gainRate, day, dayRate } = portfolio;
  const mover = biggestMove(rows);
  const [largest] = rows;
  return (
    <Answer title={`${rows.length} 檔持股現在值 ${formatMoney(value)}，${outcomeText(gainRate)}`} testId="holdings-headline">
      投入 {exactMoney(paid)}，帳面 {signedMoney(gain)}。
      {day !== null && <>{date} 這一天 {signedMoney(day)}（{formatSignedPercent(dayRate, 2)}）{mover && rows.length > 1 ? `，影響最大的是${mover.name}，${signedMoney(mover.day!)}` : ""}。</>}
      {rows.length > 1 && largest && <>最大的一檔是{largest.name}，占 {formatPercent(largest.weight, 0)}。</>}
    </Answer>
  );
}

/** Percentages only, so the picture can be shared without saying how much money there is. */
function HoldingsPicture({ rows }: { rows: readonly HoldingRow[] }) {
  const shown = [...rows].sort((a, b) => b.gainRate - a.gainRate).slice(0, PICTURE_ROWS);
  const most = Math.max(...shown.map((r) => Math.abs(r.gainRate)), 0.01);
  return (
    <svg data-share className="holdings-picture" viewBox={`0 0 440 ${shown.length * 44}`}>
      {shown.map((r, i) => {
        const width = (Math.abs(r.gainRate) / most) * 330;
        return (
          <g key={r.symbol} transform={`translate(0 ${i * 44})`}>
            <text x="0" y="16">{r.symbol} {r.name}</text>
            <text x="440" y="16" textAnchor="end" className="holdings-rate">{formatSignedPercent(r.gainRate)}</text>
            <rect x="0" y="24" width="330" height="8" className="holdings-track" />
            <rect x="0" y="24" width={Math.max(width, 1)} height="8" data-sign={Math.sign(Number((r.gainRate * 100).toFixed(1)))} />
          </g>
        );
      })}
    </svg>
  );
}

function Row({ row, most, onEdit, onRemove }: { row: HoldingRow; most: number; onEdit: () => void; onRemove: () => void }) {
  return (
    <li data-testid="holding">
      <div className="holding-name">
        <a href={routeToHash(row.tracked ? { name: "stock", symbol: row.symbol } : { name: "market", q: row.symbol })}>{row.symbol} {row.name}</a>
        <span className="muted small">{lots(row.shares)}，成本 {formatNumber(row.cost, 2)}，收盤 {formatNumber(row.close, 2)}</span>
      </div>
      <dl>
        <div><dt>現值</dt><dd>{formatMoney(row.value)}<small>占 {formatPercent(row.weight, 0)}</small></dd></div>
        <div><dt>賺賠</dt><dd data-sign={signOf(row.gain)}>{signedMoney(row.gain)}<small>{formatSignedPercent(row.gainRate)}</small></dd></div>
        <div><dt>這一天</dt><dd data-sign={signOf(row.day)}>{row.day === null ? "—" : signedMoney(row.day)}<small>{formatSignedPercent(row.dayRate, 2)}</small></dd></div>
      </dl>
      <span className="holding-bar" aria-hidden="true"><i data-sign={signOf(row.gain)} style={{ width: `${(Math.abs(row.gain) / most) * 100}%` }} /></span>
      <div className="holding-actions">
        <button type="button" className="link-button" onClick={onEdit}>修改<span className="visually-hidden"> {row.symbol} {row.name}</span></button>
        <button type="button" className="link-button" onClick={onRemove}>移出<span className="visually-hidden"> {row.symbol} {row.name}</span></button>
      </div>
    </li>
  );
}

const PERIODS: { key: TrendPeriod; label: string }[] = [{ key: "3m", label: "近 3 個月" }, { key: "1y", label: "近 1 年" }, { key: "all", label: "全部" }];
const axisMoney = (v: number) => (Math.abs(v) >= 10_000 ? `${formatNumber(v / 10_000, v % 10_000 ? 1 : 0)}萬` : formatNumber(v, 0));

/** The same shares at past closes: how the value got to where it is now, not a record of what was bought when. */
function Trend({ holdings, book }: { holdings: readonly Holding[]; book: ReadonlyMap<string, Quote> }) {
  const overview = useDataset("overview.json");
  const [period, setPeriod] = useState<TrendPeriod>("1y");
  const trend = useMemo(() => (overview.status === "ready" ? holdingsTrend(holdings, overview.data, period) : null), [overview, holdings, period]);
  const risk=useMemo(()=>overview.status==="ready"?contributions(holdings,overview.data):[],[overview,holdings]);
  // The list above works without the price history, so a failed load only leaves this part out.
  if (overview.status === "error") return null;
  const nameOf = (symbol: string) => `${symbol} ${book.get(symbol)?.name ?? ""}`.trim();
  const now = trend?.value.at(-1);
  return (
    <section className="holding-trend" aria-labelledby="holding-trend-title" aria-busy={overview.status !== "ready"} data-testid="holding-trend">
      <details><summary className="workbench-title">持股風險貢獻</summary><p>近 60 個交易日，以目前市值權重計算各檔與組合的報酬相關及變異數貢獻。負貢獻代表抵銷部分波動。</p>
        {risk.length?risk.map(x=><p key={x.symbol}>{x.symbol} · 貢獻 {(100*x.share).toFixed(1)}% · 相關 {x.corr?.toFixed(2)??"—"}</p>):<p>資料不完整或組合無波動，無法計算。</p>}</details>
      <div className="holding-trend-head">
        <h2 id="holding-trend-title">持股走勢</h2>
        <fieldset className="segmented segmented-compact">
          <legend className="visually-hidden">期間</legend>
          {PERIODS.map(({ key, label }) => <label key={key}><input type="radio" name="trend-period" checked={period === key} onChange={() => setPeriod(key)} /><span>{label}</span></label>)}
        </fieldset>
      </div>
      {overview.status !== "ready" ? <div className="holding-trend-wait"><Loading /></div> : !trend ? (
        <p className="muted">這些持股都沒有歷史價格，畫不出走勢。本站有歷史價格的標的共 {overview.data.symbols.filter((s) => !s.is_control).length} 檔。</p>
      ) : (
        <>
          <p className="holding-trend-answer" aria-live="polite">同樣的股數，{trend.dates[0]} 值 {formatMoney(trend.value[0]!)}，{trend.dates.at(-1)} 值 {formatMoney(now!)}，{Math.abs(trend.change) < 0.0005 ? "幾乎沒變" : `${trend.change > 0 ? "多了" : "少了"} ${formatPercent(Math.abs(trend.change))}`}。</p>
          <ChartFrame title="手上這些持股，每天值多少（元）" summary={`最高 ${exactMoney(trend.high.value)}，最低 ${exactMoney(trend.low.value)}，最後 ${exactMoney(now!)}`}
            table={
              <table data-testid="trend-table">
                <thead><tr><th scope="col">日期</th><th scope="col" className="num">價值</th></tr></thead>
                <tbody>{trend.dates.flatMap((date, i) => (i % 21 === 0 || i === trend.dates.length - 1 ? [<tr key={date}><th scope="row">{date}</th><td className="num">{exactMoney(trend.value[i]!)}</td></tr>] : []))}</tbody>
              </table>
            }>
            <LineChart series={[{ key: "value", label: "價值", tone: 1, values: trend.value }]} labels={trend.dates} format={axisMoney} valueFormat={exactMoney} reference={{ value: trend.paid, label: `投入 ${formatMoney(trend.paid)}` }} height={260} />
          </ChartFrame>
          <dl className="holding-trend-figures">
            <div><dt>最高</dt><dd>{formatMoney(trend.high.value)}<small>{trend.high.date}</small></dd></div>
            <div><dt>最低</dt><dd>{formatMoney(trend.low.value)}<small>{trend.low.date}</small></dd></div>
            <div><dt>年化波動度</dt><dd>{trend.volatility === null ? "資料不足" : formatPercent(trend.volatility)}<small>依這段期間每日報酬，至少需 20 筆</small></dd></div>
            <div><dt>中途最多跌</dt><dd>{trend.drop ? formatPercent(-trend.drop.rate) : "沒有跌過"}<small>{trend.drop ? `${trend.drop.from} 到 ${trend.drop.to}` : "每天都沒有低於前面的高點"}</small></dd></div>
          </dl>
          {trend.left.length > 0 && <p className="notice" data-testid="trend-left">沒有歷史價格、沒算進走勢的有 {trend.left.length} 檔：{trend.left.map(nameOf).join("、")}。</p>}
          <p className="muted small">用你現在的股數乘上過去的收盤價，不是真正的買賣紀錄。價格已還原股票分割，不含現金股利、手續費和稅。</p>
        </>
      )}
    </section>
  );
}

/** The browser holds the only copy, so the reader can keep one as a file and bring it back on another phone. */
function BackupBox({ holdings, onRestore }: { holdings: readonly Holding[]; onRestore: (holdings: Holding[], label: string) => void }) {
  const [found, setFound] = useState<Extract<Backup, { ok: true }> | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const request = useRef(0), confirm = useRef<HTMLButtonElement>(null);
  const restore = (backup: Extract<Backup, { ok: true }>) => {
    setFound(null);
    setMessage(null);
    onRestore(backup.holdings, `已從${backup.saved ? ` ${backup.saved} 的` : ""}備份還原 ${backup.holdings.length} 檔${backup.skipped ? `，另有 ${backup.skipped} 筆讀不懂，沒有放進來` : ""}。`);
  };
  const read = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    const turn = ++request.current;
    setFound(null);
    setMessage(null);
    if (!file) return;
    const backup: Backup = file.size > MAX_BACKUP_BYTES ? { ok: false, reason: "這不是持股備份檔。" } : await file.text().then(readBackup, () => ({ ok: false as const, reason: "讀不到這個檔案。" }));
    // The same file can be chosen again after a change of mind.
    input.value = "";
    if (turn !== request.current) return;
    if (!backup.ok) return setMessage({ text: `${backup.reason}原本的持股沒有變。`, bad: true });
    if (holdings.length === 0) return restore(backup);
    // Drawn at once, so the button is there to take the focus.
    flushSync(() => setFound(backup));
    confirm.current?.focus();
  };
  return (
    <section className="holding-backup" aria-labelledby="holding-backup-title">
      <h2 id="holding-backup-title">備份與還原</h2>
      <p>持股只存在這個瀏覽器。換手機或清除瀏覽資料之前，先存一份檔案，之後可以還原。</p>
      <div className="row">
        {holdings.length > 0 && (
          <button type="button" className="btn" onClick={() => {
            const { name, text } = backupFile(holdings, new Date());
            downloadText(name, text, "application/json");
            setFound(null);
            setMessage({ text: `已下載 ${name}，共 ${holdings.length} 檔。` });
          }}>下載備份檔</button>
        )}
        <label className="btn holding-file">從備份檔還原<input type="file" accept="application/json,.json" onChange={(event) => void read(event.target)} /></label>
      </div>
      {found && (
        <div className="notice holding-confirm">
          <p>備份檔{found.saved ? `是 ${found.saved} 存的，` : ""}有 {found.holdings.length} 檔。還原會換掉現在的 {holdings.length} 檔。</p>
          <div className="row">
            <button ref={confirm} type="button" className="btn btn-primary" onClick={() => restore(found)}>換成備份的 {found.holdings.length} 檔</button>
            <button type="button" className="btn" onClick={() => setFound(null)}>不要換</button>
          </div>
        </div>
      )}
      <p role={message?.bad ? "alert" : "status"} className={message?.bad ? "holding-error" : "muted small"}>{message?.text}</p>
      <p className="muted small">檔案裡有股數和成本，不會上傳，也別傳給別人。</p>
    </section>
  );
}

function HoldingsView({ summary, market, storageKey }: { summary: Summary; market: TwseMarket | null; storageKey: string }) {
  const { ids, change, temporary } = useStoredList(storageKey);
  const holdings = useMemo(() => decodeHoldings(ids), [ids]);
  const book = useMemo(() => quoteBook(summary, market), [summary, market]);
  const portfolio = useMemo(() => valuePortfolio(holdings, book), [holdings, book]);
  const options = useMemo(() => [...book.values()].map((q) => ({ symbol: q.symbol, name: q.name, close: q.close, change: q.previous === null ? null : q.close / q.previous - 1 })), [book]);
  const [draft, setDraft] = useState(BLANK);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [undo, setUndo] = useState<{ label: string; before: string[] } | null>(null);
  const shares = useRef<HTMLInputElement>(null), undoButton = useRef<HTMLButtonElement>(null);
  const { rows, missing } = portfolio;
  const [limit, setLimit] = useState(3);
  const leaders = rows.slice(0, limit);
  const share = leaders.reduce((sum, row) => sum + row.weight, 0);
  const picked = book.get(draft.symbol);
  const dates = [...new Set(rows.map((r) => r.date))].sort();
  const most = Math.max(...rows.map((r) => Math.abs(r.gain)), 1);
  const full = holdings.length >= HOLDINGS_LIMIT && editing === null;

  const store = (next: readonly Holding[], label: string) => {
    setUndo({ label, before: ids });
    change(encodeHoldings(next));
  };
  const reset = () => { setDraft(BLANK); setEditing(null); setError(""); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const lot = { symbol: draft.symbol, shares: Number(draft.shares), cost: Number(draft.cost) };
    const name = picked ? `${picked.symbol} ${picked.name}` : draft.symbol;
    if (!lot.symbol) return setError("先選一檔標的。");
    if (!validShares(lot.shares)) return setError(`股數要是 ${SHARE_LIMITS[0]} 到 ${SHARE_LIMITS[1].toLocaleString("en-US")} 的整數；1 張是 1,000 股。`);
    if (!validCost(lot.cost)) return setError(`每股成本要在 ${COST_LIMITS[0]} 到 ${COST_LIMITS[1].toLocaleString("en-US")} 元之間。`);
    if (editing !== null) store(holdings.map((h) => (h.symbol === editing ? lot : h)), `已修改 ${name}。`);
    else {
      const next = addHolding(holdings, lot);
      if (!next) return setError("合計股數超過上限，沒有加入。");
      const merged = holdings.some((h) => h.symbol === lot.symbol);
      store(next, merged ? `${name} 原本就有，已合併成 ${lots(next.find((h) => h.symbol === lot.symbol)!.shares)}，平均成本 ${formatNumber(next.find((h) => h.symbol === lot.symbol)!.cost, 2)}。` : `已加入 ${name}。`);
    }
    reset();
  };
  const pick = (symbol: string) => { setDraft((d) => ({ ...d, symbol })); setError(""); requestAnimationFrame(() => shares.current?.focus()); };
  const edit = ({ symbol, shares: count, cost }: Holding) => {
    setEditing(symbol);
    setDraft({ symbol, shares: String(count), cost: String(cost) });
    setError("");
    requestAnimationFrame(() => shares.current?.focus());
  };
  const remove = (holding: Holding, name: string) => {
    if (editing === holding.symbol) reset();
    store(holdings.filter((h) => h.symbol !== holding.symbol), `已移出 ${holding.symbol} ${name}。`);
    // The pressed button is gone; the undo button is the closest thing to it.
    requestAnimationFrame(() => undoButton.current?.focus());
  };

  return (
    <>
      {rows.length > 0 ? <Conclusion portfolio={portfolio} date={dates.at(-1)!} /> : (
        <Answer title="記下持股，看現在是賺還是賠">填股數和每股成本，用最近的收盤價算給你看。資料只存在這個瀏覽器，不會上傳。</Answer>
      )}
      <form className="holding-form" onSubmit={submit} noValidate aria-label={editing === null ? "加入持股" : "修改持股"}>
        <div className="field holding-symbol">
          {editing !== null ? <><span>標的</span><strong>{editing} {picked?.name}</strong></> : (
            <>
              <label htmlFor="holding-add">標的</label>
              <SymbolSearch id="holding-add" label="標的" placeholder="輸入代號或名稱" options={options} value={draft.symbol} onChange={pick} />
            </>
          )}
        </div>
        <label className="field"><span>股數</span>
          <input ref={shares} className="input" type="number" inputMode="numeric" min={SHARE_LIMITS[0]} max={SHARE_LIMITS[1]} step={1} placeholder="1 張是 1000" value={draft.shares} onChange={(e) => setDraft({ ...draft, shares: e.target.value })} />
        </label>
        <label className="field"><span>每股成本（元）</span>
          <input className="input" type="number" inputMode="decimal" min={COST_LIMITS[0]} max={COST_LIMITS[1]} step="any" placeholder={picked ? `最近收盤 ${formatNumber(picked.close, 2)}` : "買進的平均價"} value={draft.cost} onChange={(e) => setDraft({ ...draft, cost: e.target.value })} />
        </label>
        <div className="row">
          <button type="submit" className="btn btn-primary" disabled={full}>{editing === null ? "加入" : "儲存修改"}</button>
          {editing !== null && <button type="button" className="btn" onClick={reset}>取消</button>}
        </div>
        {error && <p className="holding-error" role="alert">{error}</p>}
        {!holdings.length && (
          <div className="holding-common">
            <span className="muted small">常見標的</span>
            {COMMON.flatMap((symbol) => book.get(symbol) ?? []).map((q) => <button key={q.symbol} type="button" className="btn" aria-pressed={draft.symbol === q.symbol} onClick={() => pick(q.symbol)}>{q.symbol} {q.name}</button>)}
          </div>
        )}
        <p className="muted small holding-status" role="status">
          {holdings.length} / {HOLDINGS_LIMIT} 檔。{temporary ? "瀏覽器無法儲存，關閉頁面後會清除。" : "只存在這個瀏覽器，不會上傳。"}
          {undo && <> {undo.label}<button ref={undoButton} type="button" className="link-button" onClick={() => { change(undo.before); setUndo(null); reset(); }}>復原</button></>}
        </p>
      </form>
      {rows.length > 0 && (
        <section aria-labelledby="holdings-list">
          <h2 id="holdings-list">每一檔的賺賠</h2>
          <ul className="holdings">
            {rows.map((r) => <Row key={r.symbol} row={r} most={most} onEdit={() => edit(r)} onRemove={() => remove(r, r.name)} />)}
          </ul>
          {dates.length > 1 && <p className="muted small">有些標的最近的收盤日是 {dates[0]}。</p>}
        </section>
      )}
      {rows.length > 0 && <>
        <section className="card" aria-label="持股集中度">
          <h2>持股集中度</h2>
          <div className="allocation-ring" role="img" aria-label={"資產配置，前 " + leaders.length + " 檔占 " + formatPercent(share)}
            style={{ background: "conic-gradient(var(--accent) 0 " + formatPercent(share, 4) + ", var(--line) 0)" }}>
            <strong>{formatPercent(share)}</strong>
          </div>
          <p className="small muted">實色為下方所選部位，其餘為其他可估價持股。</p>
          <label className="field">依市值查看
            <select className="input" value={limit} onChange={(event) => setLimit(Number(event.target.value))}>
              <option value="1">最大一檔</option>
              <option value="3">前三大</option>
              <option value="5">前五大</option>
            </select>
          </label>
          <p role="status">已估價部位中，前 {leaders.length} 檔合計占 <strong>{formatPercent(share)}</strong>。</p>
          <ol>
            {leaders.map((row) => <li key={row.symbol}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                <span>{row.name}（{row.symbol}）</span><strong>{formatPercent(row.weight)}</strong>
              </div>
              <div aria-hidden="true" style={{ background: "color-mix(in srgb, currentColor 12%, transparent)", borderRadius: 8, marginBlock: "0.35rem 0.85rem" }}>
                <div style={{ width: formatPercent(row.weight, 3), height: 8, borderRadius: 8, background: "currentColor" }} />
              </div>
            </li>)}
          </ol>
          <p className="muted small">依可估價部位市值計算。共 {rows.length} 檔有報價，{holdings.length - rows.length} 檔未計入。</p>
        </section>
        <Trend holdings={holdings} book={book} />
      </>}
      {missing.length > 0 && (
        <section className="holding-missing" aria-label="沒有收盤價的持股">
          <p>{missing.length} 檔查不到最近的收盤價，沒有算進合計：</p>
          <ul>{missing.map((h) => <li key={h.symbol}>{h.symbol}，{lots(h.shares)}<button type="button" className="link-button" onClick={() => remove(h, "")}>移出<span className="visually-hidden"> {h.symbol}</span></button></li>)}</ul>
        </section>
      )}
      {market?.status !== "ok" && market?.status !== "sample" && <p className="notice">證交所的全市場報價目前讀不到，只能計算本站追蹤的 {options.length} 檔。</p>}
      {rows.length > 0 && (
        <>
          <SaveImage chart={<HoldingsPicture rows={rows} />} card={{
            file: "holdings",
            kicker: `我的持股 · ${dates.at(-1)} 收盤`,
            title: `${rows.length} 檔持股，${outcomeText(portfolio.gainRate)}`,
            figures: [
              ...(portfolio.dayRate === null ? [] : [{ label: "這一天", value: formatSignedPercent(portfolio.dayRate, 2) }]),
              { label: `最大的一檔：${rows[0]!.name}`, value: `占 ${formatPercent(rows[0]!.weight, 0)}` },
            ],
            chartTitle: `每一檔的報酬${rows.length > PICTURE_ROWS ? `（最高的 ${PICTURE_ROWS} 檔）` : ""}`,
            note: "用收盤價和自己填的成本計算，不含現金股利、手續費和稅，不構成投資建議。",
          }} />
          <p className="muted small">圖片只有百分比，不會寫出金額和股數。只算收盤價，不含現金股利、手續費和稅；股票分割或配股後，股數和成本要自己更新。</p>
        </>
      )}
      <BackupBox holdings={holdings} onRestore={(next, label) => {
        flushSync(() => {
          reset();
          store(next, label);
        });
        // What was replaced can be brought back from the line under the form, which may be off the screen.
        undoButton.current?.focus();
      }} />
    </>
  );
}

const DEFAULT_PORTFOLIO = { id: "default", name: "原有持股" };
const PORTFOLIO_LIMIT = 10;

function HoldingPortfolios({ summary, market }: { summary: Summary; market: TwseMarket | null }) {
  const { ids, change, temporary } = useStoredList("market:portfolios");
  const [active, setActive] = useState(DEFAULT_PORTFOLIO.id);
  const [privateView, setPrivateView] = useState(false);
  const [draft, setDraft] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [message, setMessage] = useState("");
  const portfolios = [DEFAULT_PORTFOLIO];
  for (const entry of ids) {
    const divider = entry.indexOf("|");
    if (divider !== 36) continue;
    const id = entry.slice(0, divider);
    const name = entry.slice(divider + 1);
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) && name.length > 0 && name.length <= 36 && !portfolios.some(item => item.id === id)) {
      portfolios.push({ id, name });
    }
    if (portfolios.length >= PORTFOLIO_LIMIT) break;
  }
  const selected = portfolios.find(item => item.id === active) ?? DEFAULT_PORTFOLIO;

  function savePortfolio(event: FormEvent) {
    event.preventDefault();
    const name = draft.normalize("NFKC").trim();
    if (!name || name.length > 36) return setMessage("請輸入 1 到 36 個字的組合名稱。");
    if (portfolios.some(item => item.name === name && (!renaming || item.id !== selected.id))) {
      return setMessage("這個組合名稱已經使用。");
    }
    if (!renaming && portfolios.length >= PORTFOLIO_LIMIT) return setMessage("組合數量已達上限。");
    if (renaming && selected.id === DEFAULT_PORTFOLIO.id) return setMessage("請選擇自訂組合再重新命名。");
    const id = renaming ? selected.id : crypto.randomUUID();
    const custom = portfolios.slice(1);
    const next = renaming ? custom.map(item => item.id === id ? { id, name } : item) : [...custom, { id, name }];
    change(next.map(item => item.id + "|" + item.name));
    setActive(id);
    setDraft("");
    setRenaming(false);
    setMessage(`已儲存組合「${name}」。`);
  }

  return (
    <>
      {!privateView && (
        <details className="card holdings-portfolios">
          <summary>投資組合 · {selected.name}</summary>
          <p className="small muted">每組獨立保存，備份與還原只影響目前的組合。{temporary && "瀏覽器暫時無法儲存組合名稱。"}</p>
          <div className="row">
            <label className="field">切換投資組合<select className="input" value={selected.id} onChange={event => {
              setActive(event.target.value);
              setDraft("");
              setRenaming(false);
              setMessage("");
            }}>{portfolios.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            {selected.id !== DEFAULT_PORTFOLIO.id && <button className="btn" type="button" onClick={() => {
              setRenaming(true);
              setDraft(selected.name);
              setMessage("");
            }}>重新命名</button>}
          </div>
          <form className="row" onSubmit={savePortfolio}>
            <label className="field">{renaming ? "新組合名稱" : "組合名稱"}<input className="input" maxLength={36}
              value={draft} onChange={event => setDraft(event.target.value)} /></label>
            <button className="btn" type="submit">{renaming ? "儲存組合名稱" : "新增組合"}</button>
            {renaming && <button className="btn" type="button" onClick={() => { setRenaming(false); setDraft(""); }}>取消命名</button>}
          </form>
          {message && <p role="status">{message}</p>}
        </details>
      )}
      <div className="row">
        <button className="btn" type="button" aria-pressed={privateView}
          onClick={() => setPrivateView(value => !value)}>持股隱私模式</button>
        {privateView && <span role="status">已隱藏持股資料。</span>}
      </div>
      {!privateView && <HoldingsView key={selected.id} summary={summary} market={market}
        storageKey={selected.id === DEFAULT_PORTFOLIO.id ? HOLDINGS_KEY : HOLDINGS_KEY + ":" + selected.id} />}
    </>
  );
}

export default function Holdings() {
  useDocumentTitle("我的持股");
  const summary = useDataset("summary.json");
  const market = useDataset("twse_market.json");
  return (
    <div className="page stack holdings-page">
      <PageHead title="我的持股">填股數和成本，看現在值多少、哪一檔影響最大。</PageHead>
      <MineTabs current="holdings" />
      <Gate<[Summary]> states={[summary]}>{(s) => (
        // The exchange file only adds stocks; without it the page still works for the ones the site tracks.
        market.status === "loading" ? <Loading /> : <HoldingPortfolios summary={s} market={market.status === "ready" ? market.data : null} />
      )}</Gate>
    </div>
  );
}
