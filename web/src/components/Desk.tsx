import { Children, Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import "./Desk.css";

const prefix = "market";
const sections = ["個人摘要", "領先標的", "市場觀察", "功能目錄"];
const intro = "從自選頁分組篩選標的，或到策略試算保存結果。";
const release = "個人工作區 1";
const key = prefix + ":desk";
const densities = ["舒適", "標準", "緊湊"];
const base = { order: sections, hidden: [] as string[], density: 1, seen: "", guide: true };
const allowed = (k: string) =>
  /^(?:market:(?:theme|desk|page-tools:v1|watch|holdings(?::[a-zA-Z0-9_-]+)?|portfolios|research-presets|saved-screens|lab-[a-z-]+)|mrl:recent-symbols)$/.test(
    k,
  );
function read() {
  try {
    const p = JSON.parse(localStorage.getItem(key) || "{}");
    const list = (a: unknown): string[] => (Array.isArray(a) ? a.filter((x) => sections.includes(x)) : []);
    return {
      order: [...new Set([...list(p.order), ...sections])],
      hidden: list(p.hidden),
      density: [0, 1, 2].includes(p.density) ? Number(p.density) : 1,
      seen: typeof p.seen === "string" ? p.seen : "",
      guide: p.guide !== false,
    };
  } catch {
    return base;
  }
}
function entries() {
  return Object.fromEntries(
    Object.keys(localStorage)
      .filter(allowed)
      .map((k) => [k, localStorage.getItem(k)!]),
  );
}
export function HomeDesk({ stamp, children }: { stamp: string; children: ReactNode }) {
  const [p, set] = useState(base);
  const [editing, edit] = useState(false);
  const [message, say] = useState("");
  const [incoming, preview] = useState<Record<string, string>>({});
  const [saved, scan] = useState<Record<string, string>>({});
  const ref = useRef<HTMLDialogElement>(null);
  const version = release + " · " + stamp;
  useEffect(() => {
    const load = () => set(read());
    load();
    window.addEventListener("storage", load);
    return () => window.removeEventListener("storage", load);
  }, []);
  function update(change: Partial<typeof base>) {
    const next = { ...p, ...change };
    set(next);
    document.documentElement.setAttribute("data-density", String(next.density));
    try {
      localStorage.setItem(key, JSON.stringify(next));
      say("設定已儲存");
    } catch {
      say("無法寫入本機，設定只在本頁有效");
    }
  }
  function move(i: number, by: number) {
    const order = [...p.order];
    order.splice(i + by, 0, ...order.splice(i, 1));
    update({ order });
  }
  function backup() {
    try {
      const url = URL.createObjectURL(
        new Blob([JSON.stringify({ site: prefix, format: 1, values: entries() })], { type: "application/json" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = prefix + "-settings.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch {
      say("無法讀取本機設定");
    }
  }
  async function inspect(file: File) {
    preview({});
    try {
      if (file.size > 2000000) throw Error();
      const d = JSON.parse(await file.text());
      if (d.site !== prefix || d.format !== 1 || !d.values || typeof d.values !== "object" || Array.isArray(d.values))
        throw Error();
      for (const [k, v] of Object.entries(d.values)) {
        if (!allowed(k) || typeof v !== "string" || v.length > 500000) throw Error();
        if (k.endsWith(":theme")) {
          if (v !== "light" && v !== "dark") throw Error();
        } else if (k.endsWith(":my-county")) {
          if (!v || v.length > 20) throw Error();
        } else if (k !== key && !k.endsWith(":page-tools:v1")) {
          const obj = JSON.parse(v);
          if (k.endsWith(":commute") || k.endsWith(":outing")) {
            if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw Error();
          } else if (!Array.isArray(obj)) throw Error();
          if (k.includes(":lab-") && obj.some((item:unknown) => typeof item !== "string")) throw Error();
        }
        if (k === key || k.endsWith(":page-tools:v1")) {
          const obj = JSON.parse(v);
          if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw Error();
        }
      }
      scan(entries());
      preview(d.values);
      say("已讀取 " + Object.keys(d.values).length + " 筆，尚未寫入");
    } catch {
      say("無法匯入，請確認檔案格式、大小與來源網站");
    }
  }
  function apply(values: Record<string, string | null>) {
    const before: Record<string, string | null> = {};
    try {
      for (const [k, v] of Object.entries(values)) {
        if (!allowed(k)) throw Error();
        before[k] = localStorage.getItem(k);
        if (v === null) localStorage.removeItem(k);
        else localStorage.setItem(k, v);
      }
      location.reload();
    } catch {
      try {
        for (const [k, v] of Object.entries(before)) {
          if (v === null) localStorage.removeItem(k);
          else localStorage.setItem(k, v);
        }
      } catch {
        say("儲存受限，請重新檢查本機資料");
        return;
      }
      say("寫入失敗，已保留原本資料");
    }
  }
  const cards = Children.toArray(children);
  return (
    <>
      <div className="desk-bar">
        <button
          type="button"
          className="btn"
          onClick={() => {
            try {
              scan(entries());
            } catch {
              say("瀏覽器不允許本機儲存");
            }
            edit(true);
            ref.current?.showModal();
          }}
        >
          首頁與個人設定
        </button>
        {p.seen !== version && (
          <details>
            <summary>{p.seen ? "資料或功能有更新" : "使用指南與更新"}</summary>
            <p>
              {version} · {intro}
            </p>
            {p.seen && <p>上次確認 {p.seen}</p>}
            <button className="btn" onClick={() => update({ seen: version })}>
              標記已讀
            </button>
          </details>
        )}
        <dialog ref={ref} className="desk-modal" aria-label="個人設定中心" onClose={()=>{edit(false);preview({});}}>
          {editing && <>
          <button type="button" className="btn" onClick={() => ref.current?.close()}>
            關閉設定
          </button>
          <h2>個人設定中心</h2>
          {p.guide && (
            <aside>
              <p>先選常用區塊，再調整閱讀密度。圖表可放大，頁尾可儲存捷徑。{intro}</p>
              <button className="btn" onClick={() => update({ guide: false })}>
                略過教學
              </button>
            </aside>
          )}
          <label>
            閱讀密度{" "}
            <select className="input" value={p.density} onChange={(e) => update({ density: Number(e.target.value) })}>
              {densities.map((x, i) => (
                <option key={x} value={i}>
                  {x}
                </option>
              ))}
            </select>
          </label>
          <h3>首頁顯示與順序</h3>
          {p.order.map((x, i) => (
            <div className="desk-row" key={x}>
              <label>
                <input
                  type="checkbox"
                  checked={!p.hidden.includes(x)}
                  onChange={(e) => update({ hidden: e.target.checked ? p.hidden.filter((y) => x !== y) : [...p.hidden, x] })}
                />{" "}
                {x}
              </label>
              <button className="btn" disabled={!i} onClick={() => move(i, -1)}>
                上移
              </button>
              <button className="btn" disabled={i === p.order.length - 1} onClick={() => move(i, 1)}>
                下移
              </button>
            </div>
          ))}
          <button className="btn" onClick={() => update(base)}>
            還原首頁與教學
          </button>
          <h3>本機資料管理</h3>
          <p>匯出包含本機私人紀錄，請妥善保管。只匯入自己保存的本站檔案，套用後將重新載入。</p>
          <button className="btn" onClick={backup}>
            匯出設定與紀錄
          </button>
          <label>
            預覽匯入{" "}
            <input
              type="file"
              accept=".json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void inspect(f);
                e.target.value = "";
              }}
            />
          </label>
          <p role="status">{message}</p>
          {Object.keys(incoming).length > 0 && (
            <section>
              {Object.entries(incoming).map(([k, v]) => (
                <p key={k}>
                  {k} · {saved[k] === undefined ? "新增" : saved[k] === v ? "重複" : "衝突"}
                </p>
              ))}
              <button
                className="btn"
                onClick={() => apply(Object.fromEntries(Object.entries(incoming).filter(([k]) => saved[k] === undefined)))}
              >
                只新增
              </button>
              <button
                className="btn"
                onClick={() => {
                  if (confirm("確定取代衝突的紀錄？")) apply(incoming);
                }}
              >
                套用並覆寫衝突
              </button>
              <button className="btn" onClick={() => preview({})}>
                取消匯入
              </button>
            </section>
          )}
          {Object.entries(saved).map(([k, v]) => (
            <div key={k} className="desk-row">
              <span>
                {k} · {v.length} 字
              </span>
              <button
                className="btn"
                onClick={() => {
                  if (confirm("清除 " + k + "？")) apply({ [k]: null });
                }}
              >
                清除此項
              </button>
            </div>
          ))}
          </>}
        </dialog>
      </div>
      {p.order.map((x) => (p.hidden.includes(x) ? null : <Fragment key={x}>{cards[sections.indexOf(x)]}</Fragment>))}
    </>
  );
}

export function DeskBoot() {
  useEffect(() => {
    document.documentElement.setAttribute("data-density", String(read().density));
  }, []);
  return null;
}

export function ChartZoom({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [headers, head] = useState<string[]>([]);
  const [rows, set] = useState<string[][]>([]);
  const [a, first] = useState(0),
    [b, last] = useState(0);
  const [wide, rotate] = useState(false);
  const [open, toggle] = useState(false);
  return (
    <>
      <button
        type="button"
        className="btn desk-zoom"
        onClick={(e) => {
          const table = e.currentTarget.closest("figure")?.querySelector("details table");
          head(Array.from(table?.querySelectorAll("thead tr:last-child th") ?? [], (c) => c.textContent?.trim() || ""));
          const data = Array.from(table?.querySelectorAll("tbody tr") ?? [], (r) =>
            Array.from(r.children, (c) => c.textContent?.trim() || ""),
          );
          set(data);
          first(0);
          last(Math.max(0, data.length - 1));
          toggle(true);
          ref.current?.showModal();
        }}
      >
        放大與對照
      </button>
      <dialog className="desk-modal desk-full" aria-label={title + "放大檢視"} ref={ref} onClose={() => toggle(false)}>
        {open && <>
        <button className="btn" onClick={() => ref.current?.close()}>
          退出放大
        </button>
        <button className="btn" aria-pressed={wide} onClick={() => rotate(!wide)}>
          橫向閱讀
        </button>
        <h2>{title}</h2>
        {open && (
          <div style={{ overflowX: "auto" }}>
            <div style={{ minWidth: wide ? 900 : 0 }}>{children}</div>
          </div>
        )}
        {rows.length > 0 && (
          <>
            <p>鎖定兩列比較，差值依畫面讀數計算（乙減甲）。</p>
            {[a, b].map((n, i) => (
              <label key={i}>
                {i ? "乙列" : "甲列"}
                <select className="input" value={n} onChange={(e) => (i ? last : first)(Number(e.target.value))}>
                  {rows.map((r, j) => (
                    <option key={j} value={j}>
                      {j + 1} · {r[0]}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            {rows[a]?.map((v, i) => {
              const w = rows[b]?.[i] ?? "";
              const numeric = /^[+-]?[\d,]+(?:\.\d+)?%?$/;
              const delta =
                numeric.test(v) && numeric.test(w) && v.endsWith("%") === w.endsWith("%")
                  ? Number(w.replace(/[,%]/g, "")) - Number(v.replace(/[,%]/g, ""))
                  : NaN;
              return (
                <p key={i}>
                  {headers[i] || "第 " + (i + 1) + " 欄"} {v} → {w}
                  {i > 0 && Number.isFinite(delta)
                    ? " · 差 " + Number(delta.toFixed(5)) + (v.endsWith("%") ? " 個百分點" : "")
                    : ""}
                </p>
              );
            })}
          </>
        )}
        </>}
      </dialog>
    </>
  );
}
