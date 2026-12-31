import { useState } from "react";

function difference(a: string, b: string) {
  const numeric = /^[+−-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?$/;
  if (!numeric.test(a) || !numeric.test(b) || a.endsWith("%") !== b.endsWith("%")) return null;
  const read = (s: string) => Number(s.replace(/[,%]/g, "").replace("−", "-"));
  const value = Number((read(b) - read(a)).toFixed(5));
  if (!Number.isFinite(value)) return null;
  return (value > 0 ? "+" : "") + value + (a.endsWith("%") ? " 個百分點" : "");
}

export function RowComparison({ headers, rows }: { headers: string[]; rows: string[][] }) {
  const end = rows.length - 1;
  const [a, first] = useState(0);
  const [b, last] = useState(end);
  const [changed, filter] = useState(false);
  const left = rows[a] ?? [];
  const right = rows[b] ?? [];
  const fields = Array.from({ length: Math.max(left.length, right.length) - 1 }, (_, j) => j + 1)
    .filter(i => !changed || left[i] !== right[i]);
  if (end < 1) return <p>可用資料不足兩列，暫時無法對照。</p>;
  return (
    <section className="row-compare" aria-label="資料列對照">
      <div className="row-actions">
        <button type="button" className="btn" onClick={() => { first(Math.max(0, rows.length - 20)); last(end); }}>末 20 筆起訖</button>
        <button type="button" className="btn" disabled={a === b} onClick={() => { first(b); last(a); }}>交換甲乙</button>
        <button type="button" className="btn" onClick={() => { first(0); last(end); }}>還原首尾</button>
        <button type="button" className="btn" aria-pressed={changed} onClick={() => filter(!changed)}>只看差異</button>
      </div>
      <div className="row-pickers">
        {[a, b].map((n, i) => (
          <label key={i}>{i ? "乙列" : "甲列"}
            <select className="input" value={n} onChange={e => (i ? last : first)(Number(e.target.value))}>
              {rows.map((r, j) => <option key={j} value={j}>{j + 1} · {r[0]}</option>)}
            </select>
          </label>
        ))}
      </div>
      <p role="status">{a === b ? "已選同一列" : "第 " + (a + 1) + " 列與第 " + (b + 1) + " 列"} · {fields.length ? "顯示 " + fields.length + " 欄" : "沒有不同的欄位"}</p>
      <div className="row-metrics">
        {fields.map(i => {
          const v = left[i] || "—", w = right[i] || "—";
          const delta = difference(v, w);
          return (
            <div key={i} className="row-metric">
              <strong>{headers[i] || "第 " + (i + 1) + " 欄"}</strong>
              <dl><div><dt>甲</dt><dd>{v}</dd></div><div><dt>乙</dt><dd>{w}</dd></div></dl>
              <span>{delta !== null ? "差 " + delta : v === "—" || w === "—" ? "資料不足" : v === w ? "相同" : "不同"}</span>
            </div>
          );
        })}
      </div>
      <p className="small">依表格順序選列，差值以畫面讀數計算（乙減甲）。不足 20 筆時取全部。個股收盤圖採取樣資料，筆數不等於交易日數。</p>
    </section>
  );
}
