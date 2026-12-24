import { useEffect, useState } from "react";
import "./Shortlist.css";

interface Props {
  storage: string;
  title: string;
  options: Map<string, string>;
  current: string[];
  limit: number;
  destination: (ids: string[]) => string;
  action: string;
}

function read(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const data: unknown = raw && raw.length <= 4096 ? JSON.parse(raw) : [];
    return Array.isArray(data) ? [...new Set(data.filter((id): id is string => typeof id === "string"))] : [];
  } catch {
    return [];
  }
}

export function Shortlist({ storage, title, options, current, limit, destination, action }: Props) {
  const [saved, setSaved] = useState(() => read(storage));
  const [temporary, setTemporary] = useState(false);
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === storage || event.key === null) {
        setSaved(read(storage));
        setTemporary(false);
      }
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [storage]);

  const ids = saved.filter(id => options.has(id)).slice(0, limit);
  function change(next: string[]) {
    setSaved(next);
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }

  return (
    <details className="card shortlist" data-testid="shortlist">
      <summary>{title} · {ids.length} / {limit}</summary>
      <p className="small muted">依加入順序比較。{temporary ? "瀏覽器無法儲存，離開此頁後會清除。" : "只儲存在這個瀏覽器，分享網址不會附上清單。"}</p>
      <div className="shortlist-actions">
        {[...new Set(current)].filter(id => !ids.includes(id)).map(id => (
          <button key={id} type="button" className="btn" disabled={ids.length >= limit}
            onClick={() => change([...ids, id])}>加入 {options.get(id)}</button>
        ))}
      </div>
      <ol>
        {ids.map(id => (
          <li key={id}>
            <div className="shortlist-actions">
              <strong>{options.get(id)}</strong>
              <button className="btn" type="button" aria-label={"移除 " + options.get(id)}
                onClick={() => change(ids.filter(old => old !== id))}>移除</button>
            </div>
          </li>
        ))}
      </ol>
      <div role="status">
        {ids.length >= 2 ? <a className="btn" href={destination(ids)}>{action}</a> : "加入至少兩項即可比較。"}
        {ids.length === limit && <span className="small"> 清單已滿，移除一項後可替換。</span>}
      </div>
    </details>
  );
}
