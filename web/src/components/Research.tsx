import { useMemo, useState } from "react";
import { strings, useShelf } from "./useShelf";
import type { Overview, Regimes, Summary, MarketEvent } from "../lib/types";
import { watchRows } from "../lib/watch";
import { routeToHash } from "../lib/router";
import { formatSignedPercent } from "../lib/format";

export function Research({ summary, ids }: { summary: Summary | null; ids: string[] }) {
  const [log] = useShelf("history", strings, []);
  const [rules, save, msg] = useShelf("threshold", strings, []);
  const [n, set] = useState(rules[0] || "3");
  const edge = Number(rules[0]);
  const hits =
    summary?.symbols.filter((s) => ids.includes(s.symbol) && s.change != null && Math.abs(s.change) * 100 >= edge) ?? [];
  return (
    <details>
      <summary className="workbench-title">研究紀錄與條件提醒{hits.length ? " · " + hits.length + " 檔符合" : ""}</summary>
      <div className="workbench">
        <label>
          自選單日漲跌幅絕對值至少（%）
          <input className="input" type="number" min="0" step=".1" value={n} onChange={(e) => set(e.target.value)} />
        </label>
        <button className="btn" disabled={!n || Number(n) < 0 || !Number.isFinite(Number(n))} onClick={() => save([n])}>
          設定提醒
        </button>
        <button className="btn" onClick={() => save([])}>
          取消提醒
        </button>
        <p>
          {msg} 開啟首頁時依收盤資料檢查。
          {!rules.length
            ? "尚未設定"
            : !summary
              ? "等待資料"
              : hits.map((s) => s.symbol + " " + formatSignedPercent(s.change!)).join("、") || "無符合標的"}
        </p>
        <p>最近三次試算</p>
        {log.slice(0, 3).map((x, i) => (
          <p key={i}>{x}</p>
        ))}
        <a href="#/lab">前往試算紀錄</a>
      </div>
    </details>
  );
}
export function History({ value }: { value: string }) {
  const [log, save, msg] = useShelf("history", strings, []);
  return (
    <details>
      <summary className="workbench-title">歷次試算結果（{log.length}）</summary>
      <button className="btn" onClick={() => save([new Date().toLocaleString("zh-TW") + " · " + value, ...log].slice(0, 20))}>
        保存本次結果
      </button>
      <p>{msg} 保存最近二十筆，結果不隨資料更新。</p>
      {log.map((x, i) => (
        <p key={i}>
          {x}{" "}
          <button className="btn" onClick={() => save(log.filter((_, j) => i !== j))}>
            刪除此筆
          </button>
        </p>
      ))}
    </details>
  );
}
export function Groups({ ids, choose }: { ids: string[]; choose: (ids: string[]) => void }) {
  const [groups, save, msg] = useShelf("groups", strings, []);
  const [name, set] = useState("");
  const [selected, pick] = useState<string[]>(ids);
  return (
    <details className="card">
      <summary className="workbench-title">管理自選群組</summary>
      <div className="workbench">
        {ids.map((x) => (
          <label key={x}>
            <input
              type="checkbox"
              checked={selected.includes(x)}
              onChange={(e) => pick(e.target.checked ? [...selected, x] : selected.filter((y) => y !== x))}
            />
            {x}
          </label>
        ))}
        <label>
          群組名稱
          <input className="input" value={name} maxLength={24} onChange={(e) => set(e.target.value.replaceAll("|", ""))} />
        </label>
        <button
          className="btn"
          disabled={!name.trim() || !ids.some((x) => selected.includes(x))}
          onClick={() =>
            save(
              [
                [name.trim(), ...ids.filter((x) => selected.includes(x))].join("|"),
                ...groups.filter((x) => !x.startsWith(name.trim() + "|")),
              ].slice(0, 12),
            )
          }
        >
          保存群組
        </button>
        <p>{msg} 同名取代，最多十二組。移出自選的標的不再顯示。</p>
        <button className="btn" onClick={() => choose(ids)}>
          全部群組
        </button>
        {groups.map((g, i) => (
          <div key={i}>
            <button className="btn" onClick={() => choose(g.split("|").slice(1))}>
              {g.split("|")[0]}
            </button>
            <button
              className="btn"
              onClick={() => {
                save(groups.filter((x) => x !== g));
                choose(ids);
              }}
            >
              移除群組
            </button>
          </div>
        ))}
      </div>
    </details>
  );
}
export function Screener({ overview, regimes }: { overview: Overview; regimes: Regimes }) {
  const [min, a] = useState("-100"),
    [vol, b] = useState(""),
    [dd, c] = useState("100"),
    [tense, d] = useState(false);
  const rows = useMemo(
    () =>
      watchRows(
        overview,
        regimes,
        overview.symbols.map((s) => s.symbol),
      ),
    [overview, regimes],
  );
  const found = rows.filter(
    (x) =>
      x.month !== null &&
      x.month * 100 >= Number(min) &&
      (!vol || (x.volatility !== null && x.volatility * 100 <= Number(vol))) &&
      Math.abs(x.drawdown) * 100 <= Number(dd) &&
      (!tense || x.tense),
  );
  return (
    <div className="workbench">
      <label>
        20 日報酬下限 %<input className="input" type="number" value={min} onChange={(e) => a(e.target.value)} />
      </label>
      <label>
        年化波動上限 %<input className="input" type="number" value={vol} onChange={(e) => b(e.target.value)} />
      </label>
      <label>
        回撤幅度上限 %<input className="input" type="number" value={dd} onChange={(e) => c(e.target.value)} />
      </label>
      <label>
        <input type="checkbox" checked={tense} onChange={(e) => d(e.target.checked)} />
        只看高波動狀態
      </label>
      <p role="status">符合 {found.length} 檔</p>
      {found.map((x) => (
        <a key={x.symbol} href={routeToHash({ name: "stock", symbol: x.symbol })}>
          {x.symbol} {x.name} {formatSignedPercent(x.month!)}
        </a>
      ))}
    </div>
  );
}
export function Month({ dates, close, events }: { dates: string[]; close: number[]; events: MarketEvent[] }) {
  const months = [...new Set(dates.map((d) => d.slice(0, 7)))].reverse();
  const [month, set] = useState(months[0]);
  const start = dates.findIndex((d) => d.startsWith(month ?? ""));
  if (start < 0) return null;
  const offset = new Date(dates[start]! + "T00:00:00Z").getUTCDay();
  return (
    <details className="card">
      <summary className="workbench-title">交易月曆</summary>
      <label>
        交易月份{" "}
        <select className="input" value={month} onChange={(e) => set(e.target.value)}>
          {months.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <p>★ 異常事件 · 空白日期沒有交易資料</p>
      <div style={{ overflowX: "auto" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(5rem,1fr))", gap: 4, minWidth: "38rem" }}>
          {Array.from("日一二三四五六").map((x) => (
            <strong key={x}>{x}</strong>
          ))}
          {dates.map((date, i) => {
            if (!date.startsWith(month!)) return null;
            const day = Number(date.slice(8, 10));
            const change = i && close[i - 1]! > 0 ? close[i]! / close[i - 1]! - 1 : null;
            return (
              <div
                key={date}
                style={{
                  gridColumn: ((day - 1 + offset) % 7) + 1,
                  gridRow: 2 + Math.floor((day - 1 + offset) / 7),
                  padding: 4,
                  border: "1px solid var(--line)",
                }}
              >
                {day}
                {events.some((e) => e.date === date) ? " ★" : ""}
                <br />
                {change == null ? "—" : formatSignedPercent(change)}
              </div>
            );
          })}
        </div>
      </div>
    </details>
  );
}
