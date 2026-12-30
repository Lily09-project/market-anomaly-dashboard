import { useEffect, useState } from "react";
import { parseRoute, routeToHash } from "../lib/router";

const key = "market:page-tools:v1";
type Pref = { track:boolean; recent:string[]; pins:string[] };
const empty:Pref = {track:false,recent:[],pins:[]};
function valid(x:unknown): x is string {
  if(typeof x!=="string" || !x.startsWith("#/") || x.length>600) return false;
  try {
    const r=parseRoute(x);
    return r.name!=="not-found" && routeToHash(r)===x;
  } catch { return false; }
}
function read():Pref {
  try {
    const s=JSON.parse(localStorage.getItem(key)||"{}");
    const list=(xs:unknown)=>Array.isArray(xs)?[...new Set(xs.filter(valid))].slice(0,6):[];
    return {track:s.track===true,recent:s.track===true?list(s.recent):[],pins:list(s.pins)};
  } catch { return empty; }
}
function record(s:Pref,href:string) {
  return s.track && valid(href)?{...s,recent:[href,...s.recent.filter(x=>x!==href)].slice(0,6)}:s;
}
function save(s:Pref) {
  try { localStorage.setItem(key,JSON.stringify(s)); return true; }
  catch { return false; }
}
const labels:Record<string,string> = {"home":"首頁","backtest":"回測","bought":"買入試算","compare":"比較","data":"資料","events":"事件","forecast":"預測","heatmap":"熱圖","holdings":"持倉","lab":"策略試算","market":"市場","regimes":"市場狀態","risk":"風險","snapshot":"快照","stock":"個股","stress":"壓力測試","watch":"自選"};
function title(x:string) {
  const route=parseRoute(x);
  const detail=x.slice(2).replace(/^[^/?]+[/?]?/,"");
  return (labels[route.name] || route.name)+(detail?" · "+decodeURIComponent(detail):"");
}

export function PageTools({href}:{href:string}) {
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    const s=read();
    if(s.track) save(record(s,href));
  },[href]);
  if(!valid(href)) return null;
  return <details className="page-tools" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>我的捷徑與分享</summary>
    {open && <Panel href={href}/>}
  </details>;
}

function Panel({href}:{href:string}) {
  const [s,set]=useState(()=>record(read(),href));
  const [status,say]=useState("");
  const [fallback,manual]=useState("");
  function update(next:Pref) {
    set(next);
    say(save(next)?"已更新本機偏好":"無法儲存偏好，關閉面板後會失效");
  }
  function move(i:number,by:number) {
    const pins=[...s.pins];
    pins.splice(i+by,0,...pins.splice(i,1));
    update({...s,pins});
  }
  async function copy(summary:boolean) {
    const url=location.origin+location.pathname+href;
    const result=document.querySelector("main h1")?.textContent || title(href);
    const value=summary?result+" · "+title(href)+"\n"+url:url;
    manual("");
    try { await navigator.clipboard.writeText(value); say("已複製"); }
    catch { manual(value); say("請手動複製下方文字"); }
  }
  return <div className="stack">
    <p>捷徑與紀錄各限六筆，只存在這個瀏覽器。分享前請確認網址中的查詢條件。</p>
    <button className="btn" type="button" disabled={s.pins.includes(href)||s.pins.length>=6} onClick={()=>update({...s,pins:[...s.pins,href]})}>加入本頁捷徑</button>
    <ol aria-label="已存捷徑">{s.pins.map((x,i)=><li key={x}>
      <a href={x}>{title(x)}</a>
      <button type="button" className="btn" disabled={!i} onClick={()=>move(i,-1)}>上移</button>
      <button type="button" className="btn" disabled={i===s.pins.length-1} onClick={()=>move(i,1)}>下移</button>
      <button type="button" className="btn" onClick={()=>update({...s,pins:s.pins.filter(y=>x!==y)})}>移除捷徑</button>
    </li>)}</ol>
    <label><input type="checkbox" checked={s.track} onChange={e=>update(record({...s,track:e.target.checked,recent:[]},href))}/> 記住最近瀏覽（關閉即清除）</label>
    {s.track && <ol aria-label="最近瀏覽">{s.recent.map(x=><li key={x}><a href={x}>{title(x)}</a></li>)}</ol>}
    <div><button type="button" className="btn" onClick={()=>void copy(false)}>複製本頁網址</button>
      <button type="button" className="btn" onClick={()=>void copy(true)}>複製查詢摘要</button>
      <button type="button" className="btn" onClick={()=>update(empty)}>重設捷徑與瀏覽偏好</button></div>
    <span role="status">{status}</span>
    {fallback && <textarea aria-label="手動複製" readOnly value={fallback} onFocus={e=>e.target.select()}/>}
  </div>;
}
