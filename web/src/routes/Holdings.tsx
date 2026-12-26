import { useMemo, useRef, useState, type FormEvent } from "react";
import { useDataset, useDocumentTitle } from "../app/hooks";
import { MineTabs } from "../components/MineTabs";
import { Answer, PageHead } from "../components/PageHead";
import { SaveImage } from "../components/SaveImage";
import { Gate, Loading } from "../components/States";
import { SymbolSearch } from "../components/SymbolSearch";
import { exactMoney, formatMoney } from "../lib/bought";
import { formatNumber, formatPercent, formatSignedPercent } from "../lib/format";
import { COMMON } from "../lib/home";
import {
  addHolding, biggestMove, COST_LIMITS, decodeHoldings, encodeHoldings, HOLDINGS_KEY, HOLDINGS_LIMIT, outcomeText, quoteBook, SHARE_LIMITS, signedMoney, validCost, validShares, valuePortfolio,
  type Holding, type HoldingRow, type Portfolio,
} from "../lib/holdings";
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

function HoldingsView({ summary, market }: { summary: Summary; market: TwseMarket | null }) {
  const { ids, change, temporary } = useStoredList(HOLDINGS_KEY);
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
        market.status === "loading" ? <Loading /> : <HoldingsView summary={s} market={market.status === "ready" ? market.data : null} />
      )}</Gate>
    </div>
  );
}
